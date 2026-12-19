import React, { useEffect, useState } from 'react';
import {
  Building2,
  Monitor,
  Moon,
  Save,
  ShieldCheck,
  Sliders,
  Sun,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import {
  appendAuditLog,
  saveBusinessSettings,
  updateBusinessProfile,
  uploadBusinessLogo,
} from '../services/firestoreService';
import {
  ALL_BUSINESS_CATEGORIES,
  isBusinessOwnerRole,
  type AuditLog,
  type BusinessSettings,
} from '../types/domain';
import { validateLogoFile } from '../utils/validation';

interface SettingsPageProps {
  settings: BusinessSettings | null;
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

export function SettingsPage({ settings, auditLogs, onRefresh }: SettingsPageProps) {
  const { firebaseUser, profile, role, activeBusiness, updateMyProfile, refreshSession } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notify } = useToast();

  const isOwner = isBusinessOwnerRole(role);

  // Personal Profile
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [department, setDepartment] = useState(profile?.department || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Business Organization Profile (Owner Only)
  const [bizName, setBizName] = useState(activeBusiness?.name || '');
  const [bizCategory, setBizCategory] = useState(activeBusiness?.category || ALL_BUSINESS_CATEGORIES[0]);
  const [bizDescription, setBizDescription] = useState(activeBusiness?.description || '');
  const [bizEmail, setBizEmail] = useState(activeBusiness?.email || '');
  const [bizPhone, setBizPhone] = useState(activeBusiness?.phone || '');
  const [bizWebsite, setBizWebsite] = useState(activeBusiness?.website || '');
  const [bizAddress, setBizAddress] = useState(activeBusiness?.address || '');
  const [bizCountry, setBizCountry] = useState(activeBusiness?.country || '');
  const [bizState, setBizState] = useState(activeBusiness?.state || '');
  const [bizCity, setBizCity] = useState(activeBusiness?.city || '');
  const [bizLogoUrl, setBizLogoUrl] = useState(activeBusiness?.logoUrl || '');
  const [bizLogoFile, setBizLogoFile] = useState<File | null>(null);
  const [savingBusiness, setSavingBusiness] = useState(false);

  // AI & Hindsight Settings (Owner Only)
  const [aiAutoRespond, setAiAutoRespond] = useState(settings?.aiAutoRespondInCustomerChat ?? true);
  const [aiTone, setAiTone] = useState<BusinessSettings['aiAssistantTone']>(
    settings?.aiAssistantTone || 'empathetic_concise'
  );
  const [retentionEnabled, setRetentionEnabled] = useState(
    settings?.hindsightRetentionEnabled ?? true
  );
  const [recallBudget, setRecallBudget] = useState<BusinessSettings['hindsightRecallBudget']>(
    settings?.hindsightRecallBudget || 'mid'
  );
  const [savingAi, setSavingAi] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setPhone(profile?.phone || '');
    setDepartment(profile?.department || '');
  }, [profile]);

  useEffect(() => {
    if (!activeBusiness) return;
    setBizName(activeBusiness.name);
    setBizCategory(activeBusiness.category);
    setBizDescription(activeBusiness.description);
    setBizEmail(activeBusiness.email);
    setBizPhone(activeBusiness.phone);
    setBizWebsite(activeBusiness.website || '');
    setBizAddress(activeBusiness.address);
    setBizCountry(activeBusiness.country);
    setBizState(activeBusiness.state);
    setBizCity(activeBusiness.city);
    setBizLogoUrl(activeBusiness.logoUrl || '');
  }, [activeBusiness]);

  useEffect(() => {
    if (!settings) return;
    setAiAutoRespond(settings.aiAutoRespondInCustomerChat);
    setAiTone(settings.aiAssistantTone);
    setRetentionEnabled(settings.hindsightRetentionEnabled);
    setRecallBudget(settings.hindsightRecallBudget);
  }, [settings]);

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      notify('Display name is required.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateMyProfile({ displayName, phone, department });
      notify('Personal profile updated.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusiness || !firebaseUser || !isOwner) return;
    setSavingBusiness(true);
    try {
      let nextLogoUrl = bizLogoUrl;
      if (bizLogoFile) {
        nextLogoUrl = await uploadBusinessLogo(activeBusiness.id, bizLogoFile);
      }
      await updateBusinessProfile(activeBusiness.id, {
        name: bizName,
        category: bizCategory,
        description: bizDescription,
        email: bizEmail,
        phone: bizPhone,
        website: bizWebsite,
        address: bizAddress,
        country: bizCountry,
        state: bizState,
        city: bizCity,
        logoUrl: nextLogoUrl,
      });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'business.profile_updated',
        resourceType: 'business',
        resourceId: activeBusiness.id,
        summary: `Updated organization profile for ${bizName}`,
      });
      setBizLogoFile(null);
      await refreshSession();
      notify('Business profile saved.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update business profile.', 'error');
    } finally {
      setSavingBusiness(false);
    }
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusiness || !firebaseUser || !isOwner) return;
    setSavingAi(true);
    try {
      await saveBusinessSettings(activeBusiness.id, firebaseUser.uid, {
        aiAutoRespondInCustomerChat: aiAutoRespond,
        aiAssistantTone: aiTone,
        hindsightRetentionEnabled: retentionEnabled,
        hindsightRecallBudget: recallBudget,
      });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'business.settings_updated',
        resourceType: 'settings',
        resourceId: `business_${activeBusiness.id}`,
        summary: `Updated Gemini & Hindsight workspace preferences`,
      });
      notify('AI & Hindsight preferences saved.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to save AI settings.', 'error');
    } finally {
      setSavingAi(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Personal Account & Appearance */}
        <div className="xl:col-span-5 space-y-6">
          <form
            onSubmit={handleSavePersonal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
              My Account Profile
            </h2>
            <div>
              <label
                htmlFor="set-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Full Name
              </label>
              <input
                id="set-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="set-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Phone
                </label>
                <input
                  id="set-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="set-dept"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Department
                </label>
                <input
                  id="set-dept"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          {/* Theme Preference */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
              Appearance Theme
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { mode: 'light', label: 'Light', icon: Sun },
                  { mode: 'dark', label: 'Dark', icon: Moon },
                  { mode: 'system', label: 'System', icon: Monitor },
                ] as Array<{
                  mode: ThemeMode;
                  label: string;
                  icon: React.ComponentType<{ className?: string }>;
                }>
              ).map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setTheme(opt.mode)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI & Hindsight Controls */}
          <form
            onSubmit={handleSaveAiSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              AI & Hindsight Memory Settings
            </h2>

            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
              <span>Auto-reply with Gemini in Customer Portal chats</span>
              <input
                type="checkbox"
                disabled={!isOwner}
                checked={aiAutoRespond}
                onChange={(e) => setAiAutoRespond(e.target.checked)}
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
              <span>Enable Hindsight long-term retention for new messages</span>
              <input
                type="checkbox"
                disabled={!isOwner}
                checked={retentionEnabled}
                onChange={(e) => setRetentionEnabled(e.target.checked)}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ai-tone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Assistant Tone
                </label>
                <select
                  id="ai-tone"
                  disabled={!isOwner}
                  value={aiTone}
                  onChange={(e) =>
                    setAiTone(e.target.value as BusinessSettings['aiAssistantTone'])
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="empathetic_concise">Empathetic & Concise</option>
                  <option value="technical_direct">Technical & Direct</option>
                  <option value="formal_enterprise">Formal Enterprise</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="ai-budget"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Hindsight Recall Depth
                </label>
                <select
                  id="ai-budget"
                  disabled={!isOwner}
                  value={recallBudget}
                  onChange={(e) =>
                    setRecallBudget(e.target.value as BusinessSettings['hindsightRecallBudget'])
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="low">Low (Fastest)</option>
                  <option value="mid">Balanced (Default)</option>
                  <option value="high">High (Deep Recall)</option>
                </select>
              </div>
            </div>

            {isOwner && (
              <button
                type="submit"
                disabled={savingAi}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {savingAi ? 'Saving...' : 'Save AI Preferences'}
              </button>
            )}
          </form>
        </div>

        {/* Business Profile + Audit Logs */}
        <div className="xl:col-span-7 space-y-6">
          <form
            onSubmit={handleSaveBusiness}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Organization Profile
              </h2>
              {!isOwner && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Only the Business Owner can edit organization details
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="sb-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Business Name
                </label>
                <input
                  id="sb-name"
                  type="text"
                  disabled={!isOwner}
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sb-cat"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Category
                </label>
                <select
                  id="sb-cat"
                  disabled={!isOwner}
                  value={bizCategory}
                  onChange={(e) => setBizCategory(e.target.value)}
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
              <label
                htmlFor="sb-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Description
              </label>
              <textarea
                id="sb-desc"
                rows={3}
                disabled={!isOwner}
                value={bizDescription}
                onChange={(e) => setBizDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
              <div>
                <label
                  htmlFor="sb-logo-url"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Logo URL
                </label>
                <input
                  id="sb-logo-url"
                  type="url"
                  disabled={!isOwner}
                  value={bizLogoUrl}
                  onChange={(e) => setBizLogoUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              {isOwner && (
                <label className="flex items-center gap-2 px-3 py-2 text-xs font-medium border border-dashed border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span className="truncate">
                    {bizLogoFile ? bizLogoFile.name : 'Upload new logo image'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const err = validateLogoFile(f);
                      if (err) {
                        notify(err, 'error');
                        return;
                      }
                      setBizLogoFile(f);
                    }}
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="sb-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Business Email
                </label>
                <input
                  id="sb-email"
                  type="email"
                  disabled={!isOwner}
                  value={bizEmail}
                  onChange={(e) => setBizEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sb-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Business Phone
                </label>
                <input
                  id="sb-phone"
                  type="tel"
                  disabled={!isOwner}
                  value={bizPhone}
                  onChange={(e) => setBizPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sb-web"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Website
                </label>
                <input
                  id="sb-web"
                  type="url"
                  disabled={!isOwner}
                  value={bizWebsite}
                  onChange={(e) => setBizWebsite(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sb-addr"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Address
              </label>
              <input
                id="sb-addr"
                type="text"
                disabled={!isOwner}
                value={bizAddress}
                onChange={(e) => setBizAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="sb-country"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Country
                </label>
                <input
                  id="sb-country"
                  type="text"
                  disabled={!isOwner}
                  value={bizCountry}
                  onChange={(e) => setBizCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sb-state"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  State
                </label>
                <input
                  id="sb-state"
                  type="text"
                  disabled={!isOwner}
                  value={bizState}
                  onChange={(e) => setBizState(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="sb-city"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  City
                </label>
                <input
                  id="sb-city"
                  type="text"
                  disabled={!isOwner}
                  value={bizCity}
                  onChange={(e) => setBizCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {isOwner && (
              <button
                type="submit"
                disabled={savingBusiness}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {savingBusiness ? 'Saving Business...' : 'Save Organization Profile'}
              </button>
            )}
          </form>

          {/* Business Audit Log */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              Workspace Security & Activity Log ({auditLogs.length})
            </h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No audit events logged in this workspace yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                {auditLogs.slice(0, 20).map((log) => (
                  <li key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">{log.summary}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {log.actorEmail} • {log.action}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {log.createdAt ? new Date(log.createdAt).toLocaleDateString() : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
