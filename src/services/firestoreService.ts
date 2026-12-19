import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  buildHindsightBankId,
  generateInviteCode,
  slugifyId,
  validateLogoFile,
} from '../utils/validation';
import {
  normalizeRole,
  resolvePortalType,
  type AIActivityLog,
  type AppNotification,
  type AuditLog,
  type Business,
  type BusinessMembership,
  type BusinessSettings,
  type BusinessStatus,
  type ChatMessage,
  type Conversation,
  type Customer,
  type CustomerConnection,
  type CustomerNote,
  type PlatformAdmin,
  type PlatformSettings,
  type SupportTicket,
  type TicketComment,
  type TicketPriority,
  type TicketStatus,
  type UserProfile,
} from '../types/domain';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapDoc<T>(id: string, data: Record<string, unknown>): T {
  return {
    ...data,
    id,
    createdAt: data.createdAt ? toIso(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? toIso(data.updatedAt) : undefined,
  } as unknown as T;
}

export async function uploadBusinessLogo(businessId: string, file: File): Promise<string> {
  const err = validateLogoFile(file);
  if (err) throw new Error(err);
  const ext = (file.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'png';
  const storageRef = ref(storage, `businesses/${businessId}/logo_${Date.now()}.${ext}`);
  try {
    await uploadBytes(storageRef, file, { contentType: file.type });
    return await getDownloadURL(storageRef);
  } catch (e) {
    throw new Error(
      e instanceof Error
        ? `Logo upload failed (${e.message}). You can also paste an image URL instead.`
        : 'Logo upload failed. You can paste a valid image URL instead.'
    );
  }
}

// ---------- Businesses & Registration ----------

export async function createBusinessRegistration(params: {
  ownerUid: string;
  name: string;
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
}): Promise<{ business: Business; membership: BusinessMembership }> {
  const businessId = slugifyId('biz', params.name);
  const inviteCode = generateInviteCode(params.name);
  const membershipId = `${businessId}_${params.ownerUid}`;

  const businessPayload = {
    id: businessId,
    name: params.name.trim().slice(0, 120),
    logoUrl: (params.logoUrl || '').trim().slice(0, 1000),
    category: params.category.trim().slice(0, 80),
    description: params.description.trim().slice(0, 1500),
    email: params.email.trim().slice(0, 254),
    phone: params.phone.trim().slice(0, 40),
    website: (params.website || '').trim().slice(0, 300),
    address: params.address.trim().slice(0, 240),
    country: params.country.trim().slice(0, 80),
    city: params.city.trim().slice(0, 80),
    state: params.state.trim().slice(0, 80),
    ownerUid: params.ownerUid,
    ownerName: params.ownerName.trim().slice(0, 120),
    ownerEmail: params.ownerEmail.trim().toLowerCase().slice(0, 254),
    ownerPhone: (params.ownerPhone || '').trim().slice(0, 40),
    status: 'pending_approval' as const,
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const membershipPayload = {
    id: membershipId,
    businessId,
    uid: params.ownerUid,
    email: params.ownerEmail.trim().toLowerCase().slice(0, 254),
    name: params.ownerName.trim().slice(0, 120),
    role: 'business_owner' as const,
    department: 'Leadership',
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'businesses', businessId), businessPayload);
    await setDoc(doc(db, 'business_memberships', membershipId), membershipPayload);
    const now = new Date().toISOString();
    return {
      business: { ...businessPayload, createdAt: now, updatedAt: now },
      membership: { ...membershipPayload, createdAt: now, updatedAt: now },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}`);
  }
}

export async function getBusinessById(businessId: string): Promise<Business | null> {
  try {
    const snap = await getDoc(doc(db, 'businesses', businessId));
    if (!snap.exists()) return null;
    return mapDoc<Business>(snap.id, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `businesses/${businessId}`);
  }
}

export async function updateBusinessProfile(
  businessId: string,
  updates: Partial<
    Pick<
      Business,
      | 'name'
      | 'logoUrl'
      | 'category'
      | 'description'
      | 'email'
      | 'phone'
      | 'website'
      | 'address'
      | 'country'
      | 'city'
      | 'state'
      | 'inviteCode'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function listAllBusinesses(): Promise<Business[]> {
  try {
    const q = query(collection(db, 'businesses'), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<Business>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function listApprovedBusinesses(): Promise<Business[]> {
  try {
    const q = query(
      collection(db, 'businesses'),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<Business>(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function findBusinessByInviteCode(code: string): Promise<Business | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  try {
    const q = query(
      collection(db, 'businesses'),
      where('status', '==', 'approved'),
      where('inviteCode', '==', clean),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return mapDoc<Business>(d.id, d.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function updateBusinessStatus(
  businessId: string,
  status: BusinessStatus,
  reviewerUid: string,
  rejectionReason?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      status,
      reviewedByUid: reviewerUid,
      reviewedAt: serverTimestamp(),
      rejectionReason: (rejectionReason || '').trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

// ---------- Super Admin: Platform Admins & Users ----------

export async function listPlatformAdmins(): Promise<PlatformAdmin[]> {
  try {
    const q = query(collection(db, 'platform_admins'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<PlatformAdmin>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'platform_admins');
  }
}

export async function createPlatformAdminInvite(input: {
  email: string;
  name: string;
  createdByUid: string;
}): Promise<PlatformAdmin> {
  const id = slugifyId('padm', input.name);
  const payload = {
    id,
    email: input.email.trim().toLowerCase().slice(0, 254),
    name: input.name.trim().slice(0, 120),
    role: 'platform_admin' as const,
    status: 'invited' as const,
    createdByUid: input.createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'platform_admins', id), payload);
    const now = new Date().toISOString();
    return { ...payload, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `platform_admins/${id}`);
  }
}

export async function updatePlatformAdminStatus(
  adminId: string,
  status: PlatformAdmin['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'platform_admins', adminId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `platform_admins/${adminId}`);
  }
}

export async function deletePlatformAdminRecord(adminId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'platform_admins', adminId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `platform_admins/${adminId}`);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const mapped = mapDoc<UserProfile>(d.id, d.data());
      return {
        ...mapped,
        role: normalizeRole(mapped.role),
        portalType: resolvePortalType(mapped.portalType, mapped.role),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserStatus(
  uid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function listAllCustomersForAdmin(): Promise<Customer[]> {
  try {
    const q = query(collection(db, 'customers'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDoc<Customer>(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function listAllTicketsForAdmin(): Promise<SupportTicket[]> {
  try {
    const q = query(collection(db, 'support_tickets'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDoc<SupportTicket>(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'support_tickets');
  }
}

// ---------- Business Team Memberships ----------

export async function listBusinessTeamMembers(businessId: string): Promise<BusinessMembership[]> {
  try {
    const q = query(
      collection(db, 'business_memberships'),
      where('businessId', '==', businessId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<BusinessMembership>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'business_memberships');
  }
}

export async function inviteBusinessTeamMember(input: {
  businessId: string;
  email: string;
  name: string;
  department: string;
  invitedByUid: string;
}): Promise<BusinessMembership> {
  const id = `${input.businessId}_inv_${slugifyId('m', input.name).slice(0, 28)}`;
  const payload = {
    id,
    businessId: input.businessId,
    email: input.email.trim().toLowerCase().slice(0, 254),
    name: input.name.trim().slice(0, 120),
    role: 'support_agent' as const,
    department: input.department.trim().slice(0, 80) || 'Customer Support',
    status: 'invited' as const,
    invitedByUid: input.invitedByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'business_memberships', id), payload);
    const now = new Date().toISOString();
    return { ...payload, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `business_memberships/${id}`);
  }
}

export async function updateBusinessMembership(
  membershipId: string,
  updates: Partial<Pick<BusinessMembership, 'name' | 'department' | 'status' | 'role'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'business_memberships', membershipId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `business_memberships/${membershipId}`);
  }
}

export async function removeBusinessMembership(membershipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'business_memberships', membershipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `business_memberships/${membershipId}`);
  }
}

// ---------- Customer Connections & Business-Scoped Customers ----------

export async function listCustomerConnections(customerUid: string): Promise<CustomerConnection[]> {
  try {
    const q = query(
      collection(db, 'customer_connections'),
      where('customerUid', '==', customerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<CustomerConnection>(d.id, d.data()))
      .filter((c) => c.status === 'active');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customer_connections');
  }
}

export async function connectCustomerToBusiness(params: {
  business: Business;
  customerUid: string;
  customerName: string;
  customerEmail: string;
  connectionType: CustomerConnection['connectionType'];
}): Promise<{ connection: CustomerConnection; customer: Customer }> {
  const connId = `${params.business.id}_${params.customerUid}`;
  const connRef = doc(db, 'customer_connections', connId);
  try {
    const existingConn = await getDoc(connRef);
    if (existingConn.exists()) {
      const conn = mapDoc<CustomerConnection>(existingConn.id, existingConn.data());
      const custSnap = await getDoc(doc(db, 'customers', conn.customerId));
      if (custSnap.exists()) {
        return {
          connection: conn,
          customer: mapDoc<Customer>(custSnap.id, custSnap.data()),
        };
      }
    }

    const customerId = slugifyId('cust', params.customerName);
    const hindsightBankId = buildHindsightBankId(params.business.id, customerId);
    const customerPayload = {
      id: customerId,
      businessId: params.business.id,
      customerUid: params.customerUid,
      fullName: params.customerName.trim().slice(0, 120),
      email: params.customerEmail.trim().toLowerCase().slice(0, 254),
      company: params.business.name,
      phone: '',
      accountTier: 'Standard' as const,
      status: 'active' as const,
      hindsightBankId,
      memoryConsent: true,
      ownerUid: params.customerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const connPayload = {
      id: connId,
      businessId: params.business.id,
      customerUid: params.customerUid,
      customerId,
      customerName: params.customerName.trim().slice(0, 120),
      customerEmail: params.customerEmail.trim().toLowerCase().slice(0, 254),
      businessName: params.business.name,
      connectionType: params.connectionType,
      status: 'active' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'customers', customerId), customerPayload);
    await setDoc(connRef, connPayload);

    const now = new Date().toISOString();
    return {
      connection: { ...connPayload, createdAt: now, updatedAt: now },
      customer: { ...customerPayload, createdAt: now, updatedAt: now },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customer_connections/${connId}`);
  }
}

export async function disconnectCustomerBusiness(connectionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customer_connections', connectionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customer_connections/${connectionId}`);
  }
}

export async function listBusinessCustomers(businessId: string): Promise<Customer[]> {
  try {
    const q = query(
      collection(db, 'customers'),
      where('businessId', '==', businessId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<Customer>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function listCustomerOwnRecords(customerUid: string): Promise<Customer[]> {
  try {
    const q = query(
      collection(db, 'customers'),
      where('customerUid', '==', customerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDoc<Customer>(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function createBusinessCustomer(
  businessId: string,
  ownerUid: string,
  input: {
    fullName: string;
    email: string;
    company: string;
    phone?: string;
    accountTier: Customer['accountTier'];
    status?: Customer['status'];
    memoryConsent: boolean;
    customerUid?: string;
  }
): Promise<Customer> {
  const id = slugifyId('cust', input.fullName);
  const hindsightBankId = buildHindsightBankId(businessId, id);
  const payload = {
    id,
    businessId,
    ...(input.customerUid ? { customerUid: input.customerUid } : {}),
    fullName: input.fullName.trim().slice(0, 120),
    email: input.email.trim().toLowerCase().slice(0, 254),
    company: input.company.trim().slice(0, 120),
    phone: (input.phone || '').trim().slice(0, 40),
    accountTier: input.accountTier,
    status: input.status || ('active' as const),
    hindsightBankId,
    memoryConsent: input.memoryConsent,
    ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'customers', id), payload);
    const now = new Date().toISOString();
    return { ...payload, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `customers/${id}`);
  }
}

export async function updateCustomerRecord(
  customerId: string,
  updates: Partial<
    Pick<
      Customer,
      'fullName' | 'email' | 'company' | 'phone' | 'accountTier' | 'status' | 'memoryConsent'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function deleteCustomerRecord(customerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
  }
}

// ---------- Customer Notes (Business Internal Only) ----------

export async function listCustomerNotes(
  businessId: string,
  customerId?: string
): Promise<CustomerNote[]> {
  try {
    const q = query(
      collection(db, 'customer_notes'),
      where('businessId', '==', businessId),
      limit(100)
    );
    const snap = await getDocs(q);
    const mapped = snap.docs.map((d) => mapDoc<CustomerNote>(d.id, d.data()));
    const filtered = customerId ? mapped.filter((n) => n.customerId === customerId) : mapped;
    return filtered.sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customer_notes');
  }
}

export async function createCustomerNoteRecord(input: {
  businessId: string;
  customerId: string;
  authorUid: string;
  authorName: string;
  content: string;
  category: CustomerNote['category'];
}): Promise<CustomerNote> {
  const id = slugifyId('cnote');
  const payload = {
    id,
    businessId: input.businessId,
    customerId: input.customerId,
    authorUid: input.authorUid,
    authorName: input.authorName.trim().slice(0, 120) || 'Support Agent',
    content: input.content.trim().slice(0, 4000),
    category: input.category,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'customer_notes', id), payload);
    const now = new Date().toISOString();
    return { ...payload, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `customer_notes/${id}`);
  }
}

export async function deleteCustomerNoteRecord(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customer_notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customer_notes/${noteId}`);
  }
}

// ---------- Conversations & Real-Time Subscriptions ----------

export async function listBusinessConversations(businessId: string): Promise<Conversation[]> {
  try {
    const q = query(
      collection(db, 'conversations'),
      where('businessId', '==', businessId),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<Conversation>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'conversations');
  }
}

export function subscribeBusinessConversations(
  businessId: string,
  onData: (items: Conversation[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('businessId', '==', businessId),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc<Conversation>(d.id, d.data()))
        .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
    }
  );
}

export function subscribeCustomerConversations(
  customerUid: string,
  onData: (items: Conversation[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('customerUid', '==', customerUid),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc<Conversation>(d.id, d.data()))
        .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
    }
  );
}

export async function createConversationRecord(params: {
  businessId: string;
  customerId: string;
  customerUid?: string;
  ownerUid: string;
  assignedToUid?: string;
  title: string;
  channel: Conversation['channel'];
}): Promise<Conversation> {
  const id = slugifyId('conv', params.customerId);
  const payload = {
    id,
    businessId: params.businessId,
    customerId: params.customerId,
    ...(params.customerUid ? { customerUid: params.customerUid } : {}),
    ownerUid: params.ownerUid,
    ...(params.assignedToUid ? { assignedToUid: params.assignedToUid } : {}),
    title: params.title.trim().slice(0, 200),
    channel: params.channel,
    status: 'active' as const,
    messageCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'conversations', id), payload);
    const now = new Date().toISOString();
    return { ...payload, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${id}`);
  }
}

export async function updateConversationRecord(
  conversationId: string,
  updates: Partial<Pick<Conversation, 'status' | 'title' | 'assignedToUid'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function listConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('conversationId', '==', conversationId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<ChatMessage>(d.id, d.data()))
      .sort((a, b) => Date.parse(a.createdAt || '0') - Date.parse(b.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/messages`);
  }
}

export function subscribeConversationMessages(
  conversationId: string,
  onData: (items: ChatMessage[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('conversationId', '==', conversationId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc<ChatMessage>(d.id, d.data()))
        .sort((a, b) => Date.parse(a.createdAt || '0') - Date.parse(b.createdAt || '0'));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
    }
  );
}

export async function appendConversationMessage(params: {
  conversationId: string;
  businessId: string;
  customerId: string;
  customerUid?: string;
  senderType: ChatMessage['senderType'];
  senderUid?: string;
  senderName?: string;
  content: string;
  recalledMemoriesCount?: number;
  retainedToHindsight?: boolean;
  model?: string;
  nextMessageCount: number;
  nextStatus?: Conversation['status'];
}): Promise<ChatMessage> {
  const msgId = slugifyId('msg');
  const msgRef = doc(db, 'conversations', params.conversationId, 'messages', msgId);
  const convRef = doc(db, 'conversations', params.conversationId);

  const payload = {
    id: msgId,
    conversationId: params.conversationId,
    businessId: params.businessId,
    customerId: params.customerId,
    ...(params.customerUid ? { customerUid: params.customerUid } : {}),
    senderType: params.senderType,
    ...(params.senderUid ? { senderUid: params.senderUid } : {}),
    ...(params.senderName ? { senderName: params.senderName.slice(0, 120) } : {}),
    content: params.content.slice(0, 8000),
    recalledMemoriesCount: params.recalledMemoriesCount ?? 0,
    retainedToHindsight: Boolean(params.retainedToHindsight),
    ...(params.model ? { model: params.model.slice(0, 100) } : {}),
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, payload);
    batch.update(convRef, {
      messageCount: params.nextMessageCount,
      lastMessagePreview: params.content.slice(0, 140),
      lastMessageAt: serverTimestamp(),
      ...(params.nextStatus ? { status: params.nextStatus } : {}),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `conversations/${params.conversationId}/messages/${msgId}`
    );
  }
}

// ---------- Support Tickets & Comments ----------

export async function listBusinessTickets(businessId: string): Promise<SupportTicket[]> {
  try {
    const q = query(
      collection(db, 'support_tickets'),
      where('businessId', '==', businessId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<SupportTicket>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'support_tickets');
  }
}

export function subscribeBusinessTickets(
  businessId: string,
  onData: (items: SupportTicket[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'support_tickets'),
    where('businessId', '==', businessId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc<SupportTicket>(d.id, d.data()))
        .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
      onData(items);
    },
    (err) => onError?.(err.message)
  );
}

export function subscribeCustomerTickets(
  customerUid: string,
  onData: (items: SupportTicket[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'support_tickets'),
    where('customerUid', '==', customerUid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDoc<SupportTicket>(d.id, d.data()))
        .sort((a, b) => Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0'));
      onData(items);
    },
    (err) => onError?.(err.message)
  );
}

export async function createSupportTicketRecord(
  ownerUid: string,
  input: {
    businessId: string;
    customerId: string;
    customerUid?: string;
    conversationId?: string;
    title: string;
    description: string;
    category: SupportTicket['category'];
    priority: TicketPriority;
    status?: TicketStatus;
    assignedToUid?: string;
    internalNotes?: string;
    dueDate?: string;
  }
): Promise<SupportTicket> {
  const id = slugifyId('tkt', input.category);
  const payload: Record<string, unknown> = {
    id,
    businessId: input.businessId,
    customerId: input.customerId,
    ...(input.customerUid ? { customerUid: input.customerUid } : {}),
    conversationId: input.conversationId || '',
    ownerUid,
    ...(input.assignedToUid ? { assignedToUid: input.assignedToUid } : {}),
    title: input.title.trim().slice(0, 200),
    description: input.description.trim().slice(0, 4000),
    category: input.category,
    priority: input.priority,
    status: input.status || ('New' as const),
    ...(input.internalNotes ? { internalNotes: input.internalNotes.trim().slice(0, 4000) } : {}),
    ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'support_tickets', id), payload);
    const now = new Date().toISOString();
    return { ...(payload as unknown as SupportTicket), createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `support_tickets/${id}`);
  }
}

export async function updateSupportTicketRecord(
  ticketId: string,
  updates: Partial<
    Pick<
      SupportTicket,
      | 'status'
      | 'priority'
      | 'assignedToUid'
      | 'internalNotes'
      | 'title'
      | 'description'
      | 'category'
      | 'dueDate'
      | 'resolvedAt'
      | 'satisfactionRating'
      | 'satisfactionComment'
    >
  >
): Promise<void> {
  const clean: Record<string, unknown> = { ...updates, updatedAt: serverTimestamp() };
  if ((updates.status === 'Resolved' || updates.status === 'Closed') && !updates.resolvedAt) {
    clean.resolvedAt = new Date().toISOString();
  }
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${ticketId}`);
  }
}

export async function deleteSupportTicketRecord(ticketId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'support_tickets', ticketId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `support_tickets/${ticketId}`);
  }
}

export async function listTicketComments(
  ticketId: string,
  publicOnly = false
): Promise<TicketComment[]> {
  try {
    const q = publicOnly
      ? query(
          collection(db, 'support_tickets', ticketId, 'comments'),
          where('ticketId', '==', ticketId),
          where('visibility', '==', 'public'),
          limit(100)
        )
      : query(
          collection(db, 'support_tickets', ticketId, 'comments'),
          where('ticketId', '==', ticketId),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<TicketComment>(d.id, d.data()))
      .sort((a, b) => Date.parse(a.createdAt || '0') - Date.parse(b.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `support_tickets/${ticketId}/comments`);
  }
}

export async function appendTicketComment(input: {
  businessId: string;
  ticketId: string;
  customerId: string;
  customerUid?: string;
  authorUid: string;
  authorName: string;
  authorRole: TicketComment['authorRole'];
  visibility: 'public' | 'internal';
  content: string;
}): Promise<TicketComment> {
  const id = slugifyId('cmt');
  const payload = {
    id,
    businessId: input.businessId,
    ticketId: input.ticketId,
    customerId: input.customerId,
    ...(input.customerUid ? { customerUid: input.customerUid } : {}),
    authorUid: input.authorUid,
    authorName: input.authorName.trim().slice(0, 120) || 'User',
    authorRole: input.authorRole,
    visibility: input.visibility,
    content: input.content.trim().slice(0, 4000),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'support_tickets', input.ticketId, 'comments', id), payload);
    return { ...payload, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `support_tickets/${input.ticketId}/comments/${id}`
    );
  }
}

// ---------- Notifications, Settings & Audit Logs ----------

export async function listNotifications(
  uid: string,
  businessId?: string
): Promise<AppNotification[]> {
  try {
    const personalQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(20)
    );
    const snaps = [await getDocs(personalQ)];
    if (businessId) {
      const bizQ = query(
        collection(db, 'notifications'),
        where('businessId', '==', businessId),
        where('recipientUid', '==', ''),
        limit(20)
      );
      snaps.push(await getDocs(bizQ));
    }
    const map = new Map<string, AppNotification>();
    for (const s of snaps) {
      for (const d of s.docs) {
        map.set(d.id, mapDoc<AppNotification>(d.id, d.data()));
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0')
    );
  } catch {
    return [];
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function getPlatformSettings(): Promise<PlatformSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (!snap.exists()) return null;
    return mapDoc<PlatformSettings>(snap.id, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/platform');
  }
}

export async function savePlatformSettings(
  updatedByUid: string,
  settings: Omit<PlatformSettings, 'id' | 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  const refDoc = doc(db, 'settings', 'platform');
  try {
    await setDoc(
      refDoc,
      {
        id: 'platform',
        ...settings,
        updatedByUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/platform');
  }
}

export async function getBusinessSettings(businessId: string): Promise<BusinessSettings | null> {
  const docId = `business_${businessId}`;
  try {
    const snap = await getDoc(doc(db, 'settings', docId));
    if (!snap.exists()) return null;
    return mapDoc<BusinessSettings>(snap.id, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `settings/${docId}`);
  }
}

export async function saveBusinessSettings(
  businessId: string,
  updatedByUid: string,
  settings: Omit<BusinessSettings, 'id' | 'businessId' | 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  const docId = `business_${businessId}`;
  try {
    await setDoc(
      doc(db, 'settings', docId),
      {
        id: docId,
        businessId,
        ...settings,
        updatedByUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${docId}`);
  }
}

export async function listBusinessAIActivityLogs(businessId: string): Promise<AIActivityLog[]> {
  try {
    const q = query(
      collection(db, 'ai_activity_logs'),
      where('businessId', '==', businessId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<AIActivityLog>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'ai_activity_logs');
  }
}

export async function appendAuditLog(params: {
  businessId?: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: AuditLog['resourceType'];
  resourceId: string;
  summary: string;
}): Promise<void> {
  const id = slugifyId('log');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      ...(params.businessId ? { businessId: params.businessId } : {}),
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action.slice(0, 120),
      resourceType: params.resourceType,
      resourceId: params.resourceId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function listBusinessAuditLogs(businessId: string): Promise<AuditLog[]> {
  try {
    const q = query(
      collection(db, 'audit_logs'),
      where('businessId', '==', businessId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<AuditLog>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}

export async function listPlatformAuditLogs(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDoc<AuditLog>(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}
