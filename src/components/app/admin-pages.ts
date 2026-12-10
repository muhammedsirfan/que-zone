import { can, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';
import type { NavIcon } from './shell/nav-model';

/** The settings screens this person may open. One "Admin" tab keeps the phone menu short. */
export function adminPages(
  subject: PermissionSubject,
): { href: string; icon: NavIcon; title: string; hint: string }[] {
  const { admin } = STRINGS;
  return [
    {
      href: '/welcome',
      icon: 'welcome' as const,
      title: STRINGS.welcome.title,
      hint: admin.welcomeHint,
      show: can(subject, 'business.settings.manage'),
    },
    {
      href: '/admin/settings',
      icon: 'settings' as const,
      title: admin.settings,
      hint: admin.settingsHint,
      show: can(subject, 'business.settings.manage'),
    },
    {
      href: '/admin/users',
      icon: 'users' as const,
      title: admin.users,
      hint: admin.usersHint,
      show: can(subject, 'user.manage'),
    },
    {
      href: '/admin/billing',
      icon: 'billing' as const,
      title: admin.billing,
      hint: admin.billingHint,
      show: can(subject, 'billing.read'),
    },
    {
      href: '/reports',
      icon: 'reports' as const,
      title: admin.reports,
      hint: admin.reportsHint,
      show: can(subject, 'report.read'),
    },
    {
      href: '/admin/voice',
      icon: 'voice' as const,
      title: admin.voice,
      hint: admin.voiceHint,
      show: can(subject, 'voice.read') || can(subject, 'voice.manage'),
    },
    {
      href: '/callbacks',
      icon: 'callbacks' as const,
      title: admin.callbacks,
      hint: admin.callbacksHint,
      show: can(subject, 'callback.manage'),
    },
    {
      href: '/admin/label-presets',
      icon: 'labels' as const,
      title: admin.labelPresets,
      hint: admin.labelPresetsHint,
      show: can(subject, 'label_preset.manage'),
    },
    {
      href: '/admin/fields',
      icon: 'fields' as const,
      title: admin.fields,
      hint: admin.fieldsHint,
      show: can(subject, 'workflow.manage'),
    },
    {
      href: '/admin/steps',
      icon: 'steps' as const,
      title: admin.steps,
      hint: admin.stepsHint,
      show: can(subject, 'workflow.manage'),
    },
    {
      href: '/admin/service-types',
      icon: 'serviceTypes' as const,
      title: admin.serviceTypes,
      hint: admin.serviceTypesHint,
      show: can(subject, 'service_type.manage'),
    },
    {
      href: '/admin/audit',
      icon: 'activity' as const,
      title: admin.audit,
      hint: admin.auditHint,
      show: can(subject, 'audit.read'),
    },
  ]
    .filter((page) => page.show)
    .map(({ show: _show, ...page }) => page);
}
