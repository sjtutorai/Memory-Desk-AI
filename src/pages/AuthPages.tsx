import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Clock,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useToast } from '../components/Toast';
import { formatFirebaseAuthError, useAuth } from '../context/AuthContext';
import {
  ALL_BUSINESS_CATEGORIES,
  type Business,
  type PortalType,
} from '../types/domain';
import { validateBusinessRegistrationInput, validateLogoFile } from '../utils/validation';

export type AuthScreenMode =
  | 'admin-login'
  | 'business-login'
  | 'business-register'
  | 'customer-login'
  | 'customer-register'
  | 'forgot';

interface AuthPagesProps {
  mode: AuthScreenMode;
  onNavigate: (route: string) => void;
}

export function AuthPages({ mode, onNavigate }: AuthPagesProps) {
  const {
    signInToPortalWithEmail,
    signInToPortalWithGoogle,
    registerBusinessOwner,
    registerCustomer,
    sendPasswordReset,
    portalAuthError,
    clearPortalAuthError,
  } = useAuth();
  const { notify } = useToast();

  // Shared login / customer state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');

  // Business registration fields
  const [bizName, setBizName] = useState('');
  const [bizCategory, setBizCategory] = useState<string>(ALL_BUSINESS_CATEGORIES[0]);
  const [bizDescription, setBizDescription] = useState('');
  const [bizLogoUrl, setBizLogoUrl] = useState('');
  const [bizLogoFile, setBizLogoFile] = useState<File | null>(null);
  const [bizLogoPreview, setBizLogoPreview] = useState<string | null>(null);
  const [bizEmail, setBizEmail] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizWebsite, setBizWebsite] = useState('');
  const [bizAddress, setBizAddress] = useState('');
  const [bizCountry, setBizCountry] = useState('');
  const [bizState, setBizState] = useState('');
  const [bizCity, setBizCity] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const activePortal: PortalType =
    mode === 'admin-login'
      ? 'super_admin'
      : mode === 'business-login' || mode === 'business-register'
      ? 'business'
      : 'customer';

  const destinationAfterAuth =
    activePortal === 'super_admin'
      ? '/mainadmin/home'
      : activePortal === 'business'
      ? '/business/dashboard'
      : '/customer/home';

  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateLogoFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setBizLogoFile(file);
    setBizLogoPreview(URL.createObjectURL(file));
  };

  const handleGoogle = async () => {
    clearPortalAuthError();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await signInToPortalWithGoogle(activePortal);
      notify('Signed in with Google.', 'success');
      onNavigate(destinationAfterAuth);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearPortalAuthError();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'forgot') {
        if (!email.trim()) {
          setErrorMsg('Please enter your account email address.');
          setSubmitting(false);
          return;
        }
        await sendPasswordReset(email);
        setInfoMsg('Password reset link sent if an account exists for that email.');
        setSubmitting(false);
        return;
      }

      if (mode === 'admin-login' || mode === 'business-login' || mode === 'customer-login') {
        if (!email.trim() || !password) {
          setErrorMsg('Email and password are required.');
          setSubmitting(false);
          return;
        }
        await signInToPortalWithEmail(activePortal, email, password);
        notify('Signed in successfully.', 'success');
        onNavigate(destinationAfterAuth);
        return;
      }

      if (mode === 'customer-register') {
        if (!displayName.trim()) {
          setErrorMsg('Please enter your full name.');
          setSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        const res = await registerCustomer({
          displayName,
          email,
          password,
          phone,
        });
        notify(
          res.verificationSent
            ? 'Customer account created. Check your inbox to verify your email.'
            : 'Customer account created.',
          'success'
        );
        onNavigate('/customer/home');
        return;
      }

      if (mode === 'business-register') {
        const validationErr = validateBusinessRegistrationInput({
          name: bizName,
          category: bizCategory,
          description: bizDescription,
          email: bizEmail,
          phone: bizPhone,
          website: bizWebsite,
          address: bizAddress,
          country: bizCountry,
          city: bizCity,
          state: bizState,
          ownerName,
          ownerEmail,
        });
        if (validationErr) {
          setErrorMsg(validationErr);
          setSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Account password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        const res = await registerBusinessOwner({
          name: bizName,
          logoFile: bizLogoFile,
          logoUrl: bizLogoUrl,
          category: bizCategory,
          description: bizDescription,
          email: bizEmail,
          phone: bizPhone,
          website: bizWebsite,
          address: bizAddress,
          country: bizCountry,
          city: bizCity,
          state: bizState,
          ownerName,
          ownerEmail,
          ownerPhone,
          password,
        });
        notify(
          res.verificationSent
            ? 'Verification email sent. Verify your email to complete your business submission.'
            : 'Business registration submitted for Super Admin review.',
          'success'
        );
        onNavigate('/business/dashboard');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = errorMsg || portalAuthError;
  const isWideForm = mode === 'business-register';

  const headingMeta = {
    'admin-login': {
      kicker: 'Main Admin & Platform Owner Console',
      title: 'Main Dashboard Sign In',
      subtitle:
        'Restricted portal for the platform owner (sjtutorai@gmail.com) and invited platform administrators. Public registration is disabled.',
    },
    'business-login': {
      kicker: 'Business Owner & Authorized Team Portal',
      title: 'Sign in to your business workspace',
      subtitle: 'Access your AI Support Agent, Customer Inbox, Support Tickets, and Team.',
    },
    'business-register': {
      kicker: 'Business Onboarding Application',
      title: 'Register your business workspace',
      subtitle:
        'Submit your organization details for Super Admin approval. Approved businesses receive an isolated workspace.',
    },
    'customer-login': {
      kicker: 'Customer Support Portal',
      title: 'Customer Sign In',
      subtitle: 'Connect to businesses, chat with AI support, and track your support tickets.',
    },
    'customer-register': {
      kicker: 'Customer Support Portal',
      title: 'Create a customer account',
      subtitle: 'Register using Google or email/password to message connected businesses.',
    },
    forgot: {
      kicker: 'Account Recovery',
      title: 'Reset your password',
      subtitle: 'Enter your registered email address to receive a password reset link.',
    },
  }[mode];

  return (
    <div className="min-h-screen hero-ambient-glow flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className={`${isWideForm ? 'max-w-3xl' : 'max-w-md'} w-full mx-auto`}>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to MemoryDesk AI
        </button>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm"
        >
          <div className="mb-6">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {headingMeta.kicker}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-950 dark:text-white font-display">
              {headingMeta.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {headingMeta.subtitle}
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 leading-relaxed"
            >
              {displayError}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed"
            >
              {infoMsg}
            </div>
          )}

          {mode !== 'forgot' && mode !== 'business-register' && (
            <>
              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors"
              >
                <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Continue with Google
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400">or use email</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'business-register' ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="biz-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Business Name *
                    </label>
                    <input
                      id="biz-name"
                      type="text"
                      required
                      value={bizName}
                      onChange={(e) => setBizName(e.target.value)}
                      placeholder="Northstar Fiber Networks"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="biz-cat"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Business Category *
                    </label>
                    <select
                      id="biz-cat"
                      value={bizCategory}
                      onChange={(e) => setBizCategory(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {ALL_BUSINESS_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="biz-desc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Business Description *
                  </label>
                  <textarea
                    id="biz-desc"
                    rows={3}
                    required
                    value={bizDescription}
                    onChange={(e) => setBizDescription(e.target.value)}
                    placeholder="Describe the products or services your support team assists customers with..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label
                      htmlFor="biz-logo-file"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Business Logo Upload (PNG/JPG/WEBP/SVG, max 2 MB)
                    </label>
                    <label className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                      <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {bizLogoFile ? bizLogoFile.name : 'Choose logo image...'}
                      </span>
                      <input
                        id="biz-logo-file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleLogoSelect}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <div>
                    <label
                      htmlFor="biz-logo-url"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Or Logo Image URL (Optional)
                    </label>
                    <input
                      id="biz-logo-url"
                      type="url"
                      value={bizLogoUrl}
                      onChange={(e) => setBizLogoUrl(e.target.value)}
                      placeholder="https://example.com/logo.png"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {(bizLogoPreview || bizLogoUrl) && (
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <img
                      src={bizLogoPreview || bizLogoUrl}
                      alt="Business logo preview"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <span>Logo preview ready</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="biz-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Business Email *
                    </label>
                    <input
                      id="biz-email"
                      type="email"
                      required
                      value={bizEmail}
                      onChange={(e) => setBizEmail(e.target.value)}
                      placeholder="support@company.com"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="biz-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Business Phone *
                    </label>
                    <input
                      id="biz-phone"
                      type="tel"
                      required
                      value={bizPhone}
                      onChange={(e) => setBizPhone(e.target.value)}
                      placeholder="+1 415 555 0140"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="biz-website"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Website (Optional)
                    </label>
                    <input
                      id="biz-website"
                      type="url"
                      value={bizWebsite}
                      onChange={(e) => setBizWebsite(e.target.value)}
                      placeholder="https://company.com"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="biz-address"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Street Address *
                  </label>
                  <input
                    id="biz-address"
                    type="text"
                    required
                    value={bizAddress}
                    onChange={(e) => setBizAddress(e.target.value)}
                    placeholder="500 Market Street, Suite 400"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="biz-country"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Country *
                    </label>
                    <input
                      id="biz-country"
                      type="text"
                      required
                      value={bizCountry}
                      onChange={(e) => setBizCountry(e.target.value)}
                      placeholder="United States"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="biz-state"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      State / Province *
                    </label>
                    <input
                      id="biz-state"
                      type="text"
                      required
                      value={bizState}
                      onChange={(e) => setBizState(e.target.value)}
                      placeholder="California"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="biz-city"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      City *
                    </label>
                    <input
                      id="biz-city"
                      type="text"
                      required
                      value={bizCity}
                      onChange={(e) => setBizCity(e.target.value)}
                      placeholder="San Francisco"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                    Business Owner Account Credentials
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="owner-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Owner Full Name *
                      </label>
                      <input
                        id="owner-name"
                        type="text"
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-phone"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Owner Phone (Optional)
                      </label>
                      <input
                        id="owner-phone"
                        type="tel"
                        value={ownerPhone}
                        onChange={(e) => setOwnerPhone(e.target.value)}
                        placeholder="+1 415 555 0192"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Owner Login Email *
                      </label>
                      <input
                        id="owner-email"
                        type="email"
                        required
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="owner@company.com"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Password (min 6 chars) *
                      </label>
                      <input
                        id="owner-password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                {mode === 'customer-register' && (
                  <>
                    <div>
                      <label
                        htmlFor="cust-reg-name"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Full Name
                      </label>
                      <input
                        id="cust-reg-name"
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Jordan Lee"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cust-reg-phone"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Phone Number (Optional)
                      </label>
                      <input
                        id="cust-reg-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 415 555 0108"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Password
                      </label>
                      {mode !== 'customer-register' && (
                        <button
                          type="button"
                          onClick={() => onNavigate('/forgot-password')}
                          className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" aria-hidden="true" />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              {submitting
                ? 'Submitting...'
                : mode === 'business-register'
                ? 'Submit Business Application'
                : mode === 'customer-register'
                ? 'Create Customer Account'
                : mode === 'forgot'
                ? 'Send Reset Link'
                : 'Sign In'}
            </button>
          </form>

          {/* Portal-specific Footer Links (Strictly 3 portals, zero public Super Admin signup) */}
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            {mode === 'admin-login' && (
              <span>Platform administrators are provisioned solely by the Super Admin.</span>
            )}
            {mode === 'business-login' && (
              <>
                <span>Registering a new company?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/register')}
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Register Business
                </button>
              </>
            )}
            {mode === 'business-register' && (
              <>
                <span>Already have a business or team account?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/login')}
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Business Sign In
                </button>
              </>
            )}
            {mode === 'customer-login' && (
              <>
                <span>New customer?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/customer/register')}
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Create Customer Account
                </button>
              </>
            )}
            {mode === 'customer-register' && (
              <>
                <span>Already registered?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/customer/login')}
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Customer Sign In
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <>
                <span>Remembered your credentials?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Choose Sign-In Portal
                </button>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

interface BusinessApprovalGateProps {
  business: Business | null;
  onNavigate: (route: string) => void;
}

export function BusinessApprovalGate({ business, onNavigate }: BusinessApprovalGateProps) {
  const { firebaseUser, submitBusinessProfile, refreshSession, logout } = useAuth();
  const { notify } = useToast();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(ALL_BUSINESS_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [email, setEmail] = useState(firebaseUser?.email || '');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [ownerName, setOwnerName] = useState(firebaseUser?.displayName || '');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCompleteGoogleBiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const err = validateBusinessRegistrationInput({
      name,
      category,
      description,
      email,
      phone,
      website,
      address,
      country,
      city,
      state,
      ownerName,
      ownerEmail: firebaseUser.email || email,
    });
    if (err) {
      setErrorMsg(err);
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await submitBusinessProfile(firebaseUser, {
        name,
        logoFile,
        logoUrl,
        category,
        description,
        email,
        phone,
        website,
        address,
        country,
        city,
        state,
        ownerName,
        ownerEmail: firebaseUser.email || email,
        ownerPhone,
      });
      notify('Business profile submitted for Super Admin approval.', 'success');
    } catch (e2) {
      setErrorMsg(e2 instanceof Error ? e2.message : 'Failed to submit business profile.');
    } finally {
      setSubmitting(false);
    }
  };

  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen hero-ambient-glow flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5 shadow-sm">
          <div className="w-11 h-11 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-950 dark:text-white font-display">
              Verify your email to submit your business
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              We sent a verification email to <strong>{firebaseUser.email}</strong>. Click the link
              in your inbox, then click refresh below to finalize your business registration.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => onNavigate('/'))}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Google Business Owner who has not yet submitted business details
  if (!business) {
    return (
      <div className="min-h-screen hero-ambient-glow py-10 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                Complete Business Onboarding
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-950 dark:text-white font-display">
                Tell us about your business
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Complete your organization profile so the Super Admin can review and activate your
                dedicated workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout().then(() => onNavigate('/'))}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg shrink-0"
            >
              Sign Out
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleCompleteGoogleBiz} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="g-biz-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business Name *
                </label>
                <input
                  id="g-biz-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-biz-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Category *
                </label>
                <select
                  id="g-biz-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {ALL_BUSINESS_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="g-biz-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Description *
              </label>
              <textarea
                id="g-biz-desc"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="g-biz-logo-file" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Logo Image File (Optional)
                </label>
                <input
                  id="g-biz-logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && !validateLogoFile(f)) setLogoFile(f);
                  }}
                  className="w-full text-xs text-slate-600 dark:text-slate-300"
                />
              </div>
              <div>
                <label htmlFor="g-biz-logo-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Or Logo URL (Optional)
                </label>
                <input
                  id="g-biz-logo-url"
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="g-biz-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business Email *
                </label>
                <input
                  id="g-biz-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-biz-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business Phone *
                </label>
                <input
                  id="g-biz-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-biz-web" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Website (Optional)
                </label>
                <input
                  id="g-biz-web"
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="g-biz-addr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Street Address *
              </label>
              <input
                id="g-biz-addr"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="g-biz-country" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Country *
                </label>
                <input
                  id="g-biz-country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-biz-state" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  State *
                </label>
                <input
                  id="g-biz-state"
                  type="text"
                  required
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-biz-city" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  City *
                </label>
                <input
                  id="g-biz-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="g-owner-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Owner Name *
                </label>
                <input
                  id="g-owner-name"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="g-owner-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Owner Phone (Optional)
                </label>
                <input
                  id="g-owner-phone"
                  type="tel"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                {submitting ? 'Submitting...' : 'Submit Business for Approval'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const isPending = business.status === 'pending_approval';
  const isRejected = business.status === 'rejected';

  return (
    <div className="min-h-screen hero-ambient-glow flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5 shadow-sm"
      >
        <div
          className={`w-11 h-11 rounded-lg flex items-center justify-center ${
            isPending
              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
              : isRejected
              ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          {isPending ? (
            <Clock className="w-5 h-5" aria-hidden="true" />
          ) : isRejected ? (
            <XCircle className="w-5 h-5" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          )}
        </div>

        <div>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {business.name} · {business.category}
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-950 dark:text-white font-display">
            {isPending && 'Business Application Pending Approval'}
            {isRejected && 'Business Application Not Approved'}
            {business.status === 'suspended' && 'Business Workspace Suspended'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isPending &&
              'Your business registration has been received and is awaiting review by the platform Super Admin. Once approved, your full 7-module workspace will unlock automatically.'}
            {isRejected &&
              (business.rejectionReason ||
                'Your business application was rejected by the platform administrator.')}
            {business.status === 'suspended' &&
              'This business workspace is currently suspended. Contact the platform owner for reactivation.'}
          </p>
        </div>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1 text-slate-600 dark:text-slate-300">
          <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <Building2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            Submitted Organization Details
          </p>
          <p>
            Location: {business.city}, {business.state}, {business.country}
          </p>
          <p>Contact: {business.email} · {business.phone}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Check Approval Status
          </button>
          <button
            type="button"
            onClick={() => void logout().then(() => onNavigate('/'))}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            Sign Out
          </button>
        </div>
      </motion.div>
    </div>
  );
}
