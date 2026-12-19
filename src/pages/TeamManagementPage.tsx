import React, { useState } from 'react';
import {
  Copy,
  KeyRound,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import {
  appendAuditLog,
  inviteBusinessTeamMember,
  removeBusinessMembership,
  updateBusinessMembership,
  updateBusinessProfile,
} from '../services/firestoreService';
import {
  isBusinessOwnerRole,
  type BusinessMembership,
} from '../types/domain';
import { EMAIL_PATTERN, generateInviteCode } from '../utils/validation';

interface TeamManagementPageProps {
  teamMembers: BusinessMembership[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function TeamManagementPage({
  teamMembers,
  loading,
  onRefresh,
}: TeamManagementPageProps) {
  const { firebaseUser, role, activeBusiness, refreshSession } = useAuth();
  const { notify } = useToast();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteDepartment, setInviteDepartment] = useState('Customer Support');
  const [submitting, setSubmitting] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<BusinessMembership | null>(null);
  const [removing, setRemoving] = useState(false);

  const isOwner = isBusinessOwnerRole(role);

  const handleInviteAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness || !isOwner) return;
    if (!inviteName.trim()) {
      notify('Agent name is required.', 'error');
      return;
    }
    if (!EMAIL_PATTERN.test(inviteEmail.trim())) {
      notify('Please enter a valid work email address.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = await inviteBusinessTeamMember({
        businessId: activeBusiness.id,
        email: inviteEmail,
        name: inviteName,
        department: inviteDepartment,
        invitedByUid: firebaseUser.uid,
      });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'team.agent_invited',
        resourceType: 'team',
        resourceId: created.id,
        summary: `Invited support agent ${created.name} (${created.email})`,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteDepartment('Customer Support');
      notify(`Support agent invitation created for ${created.email}.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to invite team member.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSuspend = async (member: BusinessMembership) => {
    if (!firebaseUser || !activeBusiness || !isOwner || member.role === 'business_owner') return;
    const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
    try {
      await updateBusinessMembership(member.id, { status: nextStatus });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'team.status_updated',
        resourceType: 'team',
        resourceId: member.id,
        summary: `Set ${member.name} status to ${nextStatus}`,
      });
      notify(`${member.name} is now ${nextStatus}.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update team member.', 'error');
    }
  };

  const handleRemoveMember = async () => {
    if (!removeTarget || !firebaseUser || !activeBusiness || !isOwner) return;
    setRemoving(true);
    try {
      await removeBusinessMembership(removeTarget.id);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'team.member_removed',
        resourceType: 'team',
        resourceId: removeTarget.id,
        summary: `Removed ${removeTarget.name} from business team`,
      });
      setRemoveTarget(null);
      notify('Team member removed.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to remove member.', 'error');
    } finally {
      setRemoving(false);
    }
  };

  const handleCopyInviteCode = async () => {
    if (!activeBusiness?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(activeBusiness.inviteCode);
      notify('Customer invite code copied.', 'success');
    } catch {
      notify(`Invite code: ${activeBusiness.inviteCode}`, 'info');
    }
  };

  const handleRegenerateInviteCode = async () => {
    if (!activeBusiness || !firebaseUser || !isOwner) return;
    const nextCode = generateInviteCode(activeBusiness.name);
    try {
      await updateBusinessProfile(activeBusiness.id, { inviteCode: nextCode });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'business.invite_code_rotated',
        resourceType: 'business',
        resourceId: activeBusiness.id,
        summary: `Rotated customer connection invite code`,
      });
      await refreshSession();
      notify(`New customer invite code generated: ${nextCode}`, 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to regenerate invite code.', 'error');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      {/* Customer Invite Code Banner */}
      {activeBusiness && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Customer Connection Invite Code
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Customers can enter this code in the Customer Portal to connect directly with{' '}
                <strong>{activeBusiness.name}</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-sm font-bold text-slate-950 dark:text-white tracking-wider">
              {activeBusiness.inviteCode}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyInviteCode()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => void handleRegenerateInviteCode()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Rotate
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Invite Form */}
        {isOwner && (
          <form
            onSubmit={handleInviteAgent}
            className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Invite Support Team Member
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Invited agents claim workspace access automatically when they sign in via the{' '}
              <strong>Business Portal</strong> using the invited email address (Google or Email).
            </p>

            <div>
              <label
                htmlFor="tm-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Agent Full Name *
              </label>
              <input
                id="tm-name"
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Samira Patel"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="tm-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Work Email Address *
              </label>
              <input
                id="tm-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="agent@company.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="tm-dept"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Department
              </label>
              <input
                id="tm-dept"
                type="text"
                value={inviteDepartment}
                onChange={(e) => setInviteDepartment(e.target.value)}
                placeholder="Customer Support"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors"
            >
              {submitting ? 'Sending Invitation...' : 'Invite Support Agent'}
            </button>
          </form>
        )}

        {/* Team Roster */}
        <div
          className={`${
            isOwner ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}
        >
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              Authorized Business Team ({teamMembers.length})
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading team members...
            </div>
          ) : teamMembers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No team members registered yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Status</th>
                    {isOwner && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {teamMembers.map((member) => (
                    <tr key={member.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-950 dark:text-white">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {member.email}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                          {member.role === 'business_owner' ? 'Business Owner' : 'Support Agent'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {member.department || 'Customer Support'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            member.status === 'active'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : member.status === 'invited'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {member.status}
                        </span>
                      </td>
                      {isOwner && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {member.role !== 'business_owner' ? (
                            <div className="inline-flex items-center gap-2">
                              {member.status !== 'invited' && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleSuspend(member)}
                                  className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  {member.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(member)}
                                aria-label={`Remove ${member.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Workspace Owner</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove Team Member"
        description={`Remove ${removeTarget?.name || ''} (${removeTarget?.email || ''}) from ${activeBusiness?.name || 'this workspace'}?`}
        confirmLabel="Remove Member"
        destructive
        loading={removing}
        onConfirm={() => void handleRemoveMember()}
        onCancel={() => setRemoveTarget(null)}
      />
    </motion.div>
  );
}
