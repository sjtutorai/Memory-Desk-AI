import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createBusinessRegistration,
  getBusinessById,
  uploadBusinessLogo,
} from '../services/firestoreService';
import {
  normalizeRole,
  resolvePortalType,
  type Business,
  type BusinessMembership,
  type PortalType,
  type UserProfile,
  type UserRole,
} from '../types/domain';

const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'sjtutorai@gmail.com';

export interface BusinessRegistrationPayload {
  name: string;
  logoFile?: File | null;
  logoUrl?: string;
  category: string;
  description: string;
  email: string;
  phone: string;
  website?: string;
  address: string;
  country: string;
  city: string;
  state: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string;
  password: string;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  role: UserRole;
  portalType: PortalType;
  activeBusiness: Business | null;
  activeMembership: BusinessMembership | null;
  idToken: string | null;
  portalAuthError: string | null;
  clearPortalAuthError: () => void;
  signInToPortalWithEmail: (
    portal: PortalType,
    email: string,
    password: string
  ) => Promise<void>;
  signInToPortalWithGoogle: (portal: PortalType) => Promise<void>;
  registerBusinessOwner: (
    payload: BusinessRegistrationPayload
  ) => Promise<{ verificationSent: boolean; business: Business | null }>;
  submitBusinessProfile: (
    user: User,
    payload: Omit<BusinessRegistrationPayload, 'password'>
  ) => Promise<Business>;
  registerCustomer: (params: {
    displayName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<{ verificationSent: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateMyProfile: (updates: { displayName: string; phone?: string; department?: string }) => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function formatFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In or enable Email/Password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    default:
      return error instanceof Error ? error.message : 'Authentication request failed.';
  }
}

async function claimPendingPlatformAdminInvite(user: User): Promise<boolean> {
  const emailLower = (user.email || '').toLowerCase();
  if (!emailLower) return false;

  const directRef = doc(db, 'platform_admins', user.uid);
  const directSnap = await getDoc(directRef);
  if (directSnap.exists()) {
    return directSnap.data().status === 'active';
  }

  const q = query(
    collection(db, 'platform_admins'),
    where('email', '==', emailLower),
    limit(5)
  );
  const snap = await getDocs(q);
  const inviteDoc = snap.docs.find((d) => {
    const status = d.data().status;
    return status === 'invited' || status === 'active';
  });
  if (!inviteDoc) return false;

  const inviteData = inviteDoc.data();
  await setDoc(directRef, {
    id: user.uid,
    uid: user.uid,
    email: emailLower,
    name: inviteData.name || user.displayName || emailLower.split('@')[0],
    role: 'platform_admin',
    status: 'active',
    createdByUid: inviteData.createdByUid || user.uid,
    inviteDocId: inviteDoc.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'platform_admins', inviteDoc.id), {
    uid: user.uid,
    status: 'active',
    updatedAt: serverTimestamp(),
  });
  return true;
}

async function findOrClaimBusinessMembership(
  user: User
): Promise<BusinessMembership | null> {
  const emailLower = (user.email || '').toLowerCase();

  // 1. Check active memberships already keyed by uid
  const activeQ = query(
    collection(db, 'business_memberships'),
    where('uid', '==', user.uid),
    limit(5)
  );
  const activeSnap = await getDocs(activeQ);
  if (!activeSnap.empty) {
    const d = activeSnap.docs[0];
    return { ...(d.data() as BusinessMembership), id: d.id };
  }

  if (!emailLower) return null;

  // 2. Check pending email invites for this agent
  const inviteQ = query(
    collection(db, 'business_memberships'),
    where('email', '==', emailLower),
    limit(5)
  );
  const inviteSnap = await getDocs(inviteQ);
  const pendingDoc = inviteSnap.docs.find((d) => d.data().status === 'invited');
  if (!pendingDoc) return null;

  const inviteData = pendingDoc.data() as BusinessMembership;
  const activeId = `${inviteData.businessId}_${user.uid}`;
  await setDoc(doc(db, 'business_memberships', activeId), {
    id: activeId,
    businessId: inviteData.businessId,
    uid: user.uid,
    email: emailLower,
    name: user.displayName || inviteData.name || emailLower.split('@')[0],
    role: 'support_agent',
    department: inviteData.department || 'Customer Support',
    status: 'active',
    invitedByUid: inviteData.invitedByUid || '',
    inviteDocId: pendingDoc.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'business_memberships', pendingDoc.id), {
    uid: user.uid,
    status: 'active',
    updatedAt: serverTimestamp(),
  });

  return {
    ...inviteData,
    id: activeId,
    uid: user.uid,
    status: 'active',
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeBusiness, setActiveBusiness] = useState<Business | null>(null);
  const [activeMembership, setActiveMembership] = useState<BusinessMembership | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [portalAuthError, setPortalAuthError] = useState<string | null>(null);
  const explicitAuthFlowRef = useRef(false);

  const clearPortalAuthError = useCallback(() => setPortalAuthError(null), []);

  const hydrateUserSession = useCallback(
    async (user: User | null, expectedPortal?: PortalType) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setActiveBusiness(null);
        setActiveMembership(null);
        setIdToken(null);
        setAuthReady(true);
        return;
      }

      try {
        const token = await user.getIdToken();
        setIdToken(token);

        if (!user.emailVerified) {
          if (expectedPortal === 'super_admin') {
            await signOut(auth);
            setFirebaseUser(null);
            setProfile(null);
            setIdToken(null);
            const msg = 'Email verification is required before signing in to the Main Admin Portal.';
            setPortalAuthError(msg);
            throw new Error(msg);
          }
          setProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'User',
            portalType: expectedPortal || 'customer',
            role: expectedPortal === 'business' ? 'business_owner' : 'customer',
            status: 'active',
          });
          setActiveBusiness(null);
          setActiveMembership(null);
          setAuthReady(true);
          return;
        }

        const emailLower = (user.email || '').toLowerCase();
        const isBootstrappedSuper = emailLower === BOOTSTRAPPED_SUPER_ADMIN_EMAIL;
        const userRef = doc(db, 'users', user.uid);
        const existingUserSnap = await getDoc(userRef);
        const rawUserData = existingUserSnap.exists()
          ? (existingUserSnap.data() as Partial<UserProfile>)
          : null;

        let resolvedProfile: UserProfile | null = rawUserData
          ? {
              ...(rawUserData as UserProfile),
              uid: rawUserData.uid || user.uid,
              email: (rawUserData.email || emailLower).toLowerCase(),
              displayName:
                rawUserData.displayName ||
                user.displayName ||
                emailLower.split('@')[0] ||
                'User',
              role: normalizeRole(rawUserData.role),
              portalType: resolvePortalType(rawUserData.portalType, rawUserData.role),
              status: rawUserData.status || 'active',
            }
          : null;

        // Super Admin / Platform Admin resolution
        if (isBootstrappedSuper) {
          if (
            !resolvedProfile ||
            resolvedProfile.role !== 'super_admin' ||
            resolvedProfile.portalType !== 'super_admin' ||
            !rawUserData?.portalType
          ) {
            const payload = {
              uid: user.uid,
              email: emailLower,
              displayName: user.displayName || resolvedProfile?.displayName || 'Platform Owner',
              portalType: 'super_admin' as const,
              role: 'super_admin' as const,
              status: 'active' as const,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            try {
              if (!resolvedProfile) {
                await setDoc(userRef, payload);
              } else {
                await updateDoc(userRef, {
                  uid: user.uid,
                  email: emailLower,
                  portalType: 'super_admin',
                  role: 'super_admin',
                  ...(!rawUserData?.createdAt ? { createdAt: serverTimestamp() } : {}),
                  updatedAt: serverTimestamp(),
                });
              }
            } catch {
              // Keep hydrated super_admin state even if legacy doc migration hits a stale rule
            }
            resolvedProfile = {
              ...(resolvedProfile || {}),
              ...payload,
              createdAt: resolvedProfile?.createdAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
          }
          // Ensure platform_admins doc exists for super admin
          const paRef = doc(db, 'platform_admins', user.uid);
          const paSnap = await getDoc(paRef);
          if (!paSnap.exists()) {
            await setDoc(paRef, {
              id: user.uid,
              uid: user.uid,
              email: emailLower,
              name: resolvedProfile.displayName,
              role: 'super_admin',
              status: 'active',
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (expectedPortal === 'super_admin' || resolvedProfile?.portalType === 'super_admin') {
          const isPlatformAdmin = await claimPendingPlatformAdminInvite(user);
          if (!isPlatformAdmin) {
            await signOut(auth);
            setFirebaseUser(null);
            setProfile(null);
            setIdToken(null);
            const msg =
              'Access denied. Super Admin and Platform Admin accounts cannot be publicly registered.';
            setPortalAuthError(msg);
            throw new Error(msg);
          }
          if (!resolvedProfile) {
            const nowIso = new Date().toISOString();
            const displayName = user.displayName || emailLower.split('@')[0] || 'Platform Admin';
            await setDoc(userRef, {
              uid: user.uid,
              email: emailLower,
              displayName,
              portalType: 'super_admin' as const,
              role: 'platform_admin' as const,
              status: 'active' as const,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            resolvedProfile = {
              uid: user.uid,
              email: emailLower,
              displayName,
              portalType: 'super_admin',
              role: 'platform_admin',
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
            };
          }
        } else if (resolvedProfile && !rawUserData?.portalType) {
          try {
            await updateDoc(userRef, {
              portalType: resolvedProfile.portalType,
              role: resolvedProfile.role,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-blocking backfill; in-memory resolvedProfile already has normalized portalType
          }
        }

        // Business Portal resolution (existing owner, invited agent, or new owner)
        if (!resolvedProfile && expectedPortal === 'business') {
          const claimed = await findOrClaimBusinessMembership(user);
          const assignedRole: UserRole = claimed ? claimed.role : 'business_owner';
          const payload: Record<string, unknown> = {
            uid: user.uid,
            email: emailLower,
            displayName: user.displayName || emailLower.split('@')[0] || 'Business User',
            portalType: 'business',
            role: assignedRole,
            status: 'active',
            ...(claimed?.businessId ? { businessId: claimed.businessId } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, payload);
          resolvedProfile = {
            uid: user.uid,
            email: emailLower,
            displayName: String(payload.displayName),
            portalType: 'business',
            role: assignedRole,
            status: 'active',
            businessId: claimed?.businessId,
          };
        }

        // Customer Portal default resolution
        if (!resolvedProfile) {
          const targetPortal: PortalType = expectedPortal || 'customer';
          if (targetPortal !== 'customer') {
            await signOut(auth);
            const msg = 'No authorized account found for this portal.';
            setPortalAuthError(msg);
            throw new Error(msg);
          }
          const nowIso = new Date().toISOString();
          const displayName = user.displayName || emailLower.split('@')[0] || 'Customer';
          await setDoc(userRef, {
            uid: user.uid,
            email: emailLower,
            displayName,
            portalType: 'customer' as const,
            role: 'customer' as const,
            status: 'active' as const,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          resolvedProfile = {
            uid: user.uid,
            email: emailLower,
            displayName,
            portalType: 'customer',
            role: 'customer',
            status: 'active',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        }

        // Enforce strict portal matching when signing in through a dedicated portal login
        if (expectedPortal && resolvedProfile.portalType !== expectedPortal) {
          await signOut(auth);
          setFirebaseUser(null);
          setProfile(null);
          setIdToken(null);
          const portalLabels: Record<PortalType, string> = {
            super_admin: 'Main Admin Portal',
            business: 'Business Portal',
            customer: 'Customer Portal',
          };
          const targetLabel = portalLabels[resolvedProfile.portalType] ?? 'another portal';
          const msg = `This account belongs to the ${targetLabel}. Please sign in on the matching portal.`;
          setPortalAuthError(msg);
          throw new Error(msg);
        }

        if (resolvedProfile.status === 'suspended') {
          await signOut(auth);
          setFirebaseUser(null);
          setProfile(null);
          setIdToken(null);
          const msg = 'Your account has been suspended by a platform administrator.';
          setPortalAuthError(msg);
          throw new Error(msg);
        }

        setProfile(resolvedProfile);

        if (resolvedProfile.portalType === 'business') {
          let membership = await findOrClaimBusinessMembership(user);
          let bizId = membership?.businessId || resolvedProfile.businessId;
          if (!bizId && typeof window !== 'undefined') {
            const rawDraft = window.sessionStorage.getItem(`md_pending_biz_${user.uid}`);
            if (rawDraft) {
              try {
                const draft = JSON.parse(rawDraft) as Omit<BusinessRegistrationPayload, 'password'>;
                window.sessionStorage.removeItem(`md_pending_biz_${user.uid}`);
                const created = await createBusinessRegistration({
                  ownerUid: user.uid,
                  name: draft.name,
                  logoUrl: draft.logoUrl,
                  category: draft.category,
                  description: draft.description,
                  email: draft.email,
                  phone: draft.phone,
                  website: draft.website,
                  address: draft.address,
                  country: draft.country,
                  city: draft.city,
                  state: draft.state,
                  ownerName: draft.ownerName,
                  ownerEmail: draft.ownerEmail || user.email || '',
                  ownerPhone: draft.ownerPhone,
                });
                bizId = created.business.id;
                membership = created.membership;
                await updateDoc(doc(db, 'users', user.uid), {
                  businessId: bizId,
                  updatedAt: serverTimestamp(),
                });
              } catch {
                // Keep manual business completion wizard if draft submission fails
              }
            }
          }
          setActiveMembership(membership);
          if (bizId) {
            const biz = await getBusinessById(bizId).catch(() => null);
            setActiveBusiness(biz);
          } else {
            setActiveBusiness(null);
          }
        } else {
          setActiveMembership(null);
          setActiveBusiness(null);
        }
      } catch (err) {
        console.error('[AuthContext] Session hydration issue:', err);
        if (expectedPortal) throw err;
      } finally {
        setAuthReady(true);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (explicitAuthFlowRef.current) {
        return;
      }
      void hydrateUserSession(user);
    });
    return unsubscribe;
  }, [hydrateUserSession]);

  const signInToPortalWithEmail = useCallback(
    async (portal: PortalType, email: string, password: string) => {
      setPortalAuthError(null);
      explicitAuthFlowRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await hydrateUserSession(cred.user, portal);
      } finally {
        explicitAuthFlowRef.current = false;
      }
    },
    [hydrateUserSession]
  );

  const signInToPortalWithGoogle = useCallback(
    async (portal: PortalType) => {
      setPortalAuthError(null);
      explicitAuthFlowRef.current = true;
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        await hydrateUserSession(cred.user, portal);
      } finally {
        explicitAuthFlowRef.current = false;
      }
    },
    [hydrateUserSession]
  );

  const submitBusinessProfile = useCallback(
    async (
      user: User,
      payload: Omit<BusinessRegistrationPayload, 'password'>
    ): Promise<Business> => {
      let logoUrl = payload.logoUrl || '';
      if (payload.logoFile) {
        try {
          logoUrl = await uploadBusinessLogo(`biz_${user.uid}`, payload.logoFile);
        } catch {
          // Allow registration to succeed cleanly even if Storage upload fails
        }
      }

      const { business } = await createBusinessRegistration({
        ownerUid: user.uid,
        name: payload.name,
        logoUrl,
        category: payload.category,
        description: payload.description,
        email: payload.email,
        phone: payload.phone,
        website: payload.website,
        address: payload.address,
        country: payload.country,
        city: payload.city,
        state: payload.state,
        ownerName: payload.ownerName,
        ownerEmail: payload.ownerEmail || user.email || '',
        ownerPhone: payload.ownerPhone,
      });

      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        await updateDoc(userRef, {
          displayName: payload.ownerName.trim(),
          role: 'business_owner',
          businessId: business.id,
          phone: (payload.ownerPhone || '').trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userRef, {
          uid: user.uid,
          email: (payload.ownerEmail || user.email || '').trim().toLowerCase(),
          displayName: payload.ownerName.trim(),
          portalType: 'business',
          role: 'business_owner',
          status: 'active',
          businessId: business.id,
          phone: (payload.ownerPhone || '').trim(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await hydrateUserSession(user, 'business');
      return business;
    },
    [hydrateUserSession]
  );

  const registerBusinessOwner = useCallback(
    async (payload: BusinessRegistrationPayload) => {
      setPortalAuthError(null);
      explicitAuthFlowRef.current = true;
      try {
        let activeUser = auth.currentUser;
        if (!activeUser) {
          const cred = await createUserWithEmailAndPassword(
            auth,
            payload.ownerEmail.trim(),
            payload.password
          );
          await updateProfile(cred.user, { displayName: payload.ownerName.trim() });
          activeUser = cred.user;
        }

        let verificationSent = false;
        if (!activeUser.emailVerified) {
          try {
            await sendEmailVerification(activeUser);
            verificationSent = true;
          } catch {
            verificationSent = false;
          }
          // Save pending business payload (excluding File object) in sessionStorage until email is verified
          try {
            const { logoFile: _f, password: _p, ...serializable } = payload;
            window.sessionStorage.setItem(
              `md_pending_biz_${activeUser.uid}`,
              JSON.stringify(serializable)
            );
          } catch {
            // ignore storage failures
          }
          await hydrateUserSession(activeUser, 'business');
          return { verificationSent, business: null };
        }

        const business = await submitBusinessProfile(activeUser, payload);
        return { verificationSent, business };
      } finally {
        explicitAuthFlowRef.current = false;
      }
    },
    [hydrateUserSession, submitBusinessProfile]
  );

  const registerCustomer = useCallback(
    async (params: {
      displayName: string;
      email: string;
      password: string;
      phone?: string;
    }) => {
      setPortalAuthError(null);
      explicitAuthFlowRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
        await updateProfile(cred.user, { displayName: params.displayName.trim() });

        let verificationSent = false;
        try {
          await sendEmailVerification(cred.user);
          verificationSent = true;
        } catch {
          verificationSent = false;
        }

        if (cred.user.emailVerified) {
          await setDoc(doc(db, 'users', cred.user.uid), {
            uid: cred.user.uid,
            email: params.email.trim().toLowerCase(),
            displayName: params.displayName.trim(),
            portalType: 'customer',
            role: 'customer',
            status: 'active',
            phone: (params.phone || '').trim(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await hydrateUserSession(cred.user, 'customer');
        return { verificationSent };
      } finally {
        explicitAuthFlowRef.current = false;
      }
    },
    [hydrateUserSession]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
    setActiveBusiness(null);
    setActiveMembership(null);
    setIdToken(null);
  }, []);

  const updateMyProfile = useCallback(
    async (updates: { displayName: string; phone?: string; department?: string }) => {
      if (!firebaseUser) throw new Error('Not authenticated.');
      try {
        await updateProfile(firebaseUser, { displayName: updates.displayName.trim() });
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          displayName: updates.displayName.trim(),
          ...(updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
          ...(updates.department !== undefined ? { department: updates.department.trim() } : {}),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: updates.displayName.trim(),
                phone: updates.phone !== undefined ? updates.phone.trim() : prev.phone,
                department: updates.department !== undefined ? updates.department.trim() : prev.department,
              }
            : prev
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser]
  );

  const refreshSession = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const token = await auth.currentUser.getIdToken(true);
    setIdToken(token);
    await hydrateUserSession(auth.currentUser);
  }, [hydrateUserSession]);

  const role: UserRole = profile ? normalizeRole(profile.role) : 'customer';
  const portalType: PortalType = profile ? profile.portalType : 'customer';

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        role,
        portalType,
        activeBusiness,
        activeMembership,
        idToken,
        portalAuthError,
        clearPortalAuthError,
        signInToPortalWithEmail,
        signInToPortalWithGoogle,
        registerBusinessOwner,
        submitBusinessProfile,
        registerCustomer,
        sendPasswordReset,
        logout,
        updateMyProfile,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
