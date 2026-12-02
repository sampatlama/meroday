import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Notice,
  Screen,
  type BadgeTone,
} from '@/shared/components';
import { getWebBaseUrl } from '@/shared/config/webUrl';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { layout, spacing } from '@/shared/theme';

import {
  createLinkInvitation,
  fetchInvitationStatus,
  revokeInvitation,
} from '../api/invitationApi';
import { QrCode } from '../components/QrCode';
import {
  invitationDisplayStatus,
  timeRemaining,
  type InvitationDisplayStatus,
} from '../domain/invitationStatus';
import { buildPublicInviteLink } from '../domain/inviteLink';
import { encodeQr, qrSvg } from '../domain/qrCode';
import { buildQrPrintHtml, qrFileName } from '../domain/qrPrint';
import { useQrExport } from '../hooks/useQrExport';
import { useQrInvitationStore } from '../store/qrInvitationStore';

const STATUS_TONE: Record<InvitationDisplayStatus, BadgeTone> = {
  pending: 'success',
  accepted: 'accent',
  expired: 'warning',
  revoked: 'danger',
};

const STATUS_LABEL = {
  pending: 'invitations.statusPending',
  accepted: 'invitations.statusAccepted',
  expired: 'invitations.statusExpired',
  revoked: 'invitations.statusRevoked',
} as const;

/**
 * Shows the QR invitation created a moment ago on this device. The raw token lives only in
 * memory (the database stores its hash), so after a reload the manager creates a new code.
 * Status is polled so the manager sees when someone joined, and revocation is immediate.
 */
export function QrInvitationScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const stored = useQrInvitationStore((s) => s.current);
  const setStored = useQrInvitationStore((s) => s.set);
  const exporter = useQrExport();
  const { width } = useWindowDimensions();
  const baseUrl = getWebBaseUrl();

  const [now, setNow] = useState(() => new Date());
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const businessId = membership?.businessId ?? '';
  // Never show a code that belongs to another business (e.g. after switching business).
  const invitation = stored && stored.businessId === businessId ? stored : null;

  const status = useQuery({
    queryKey: queryKeys.invitationStatus(businessId, invitation?.invitationId ?? ''),
    queryFn: () => fetchInvitationStatus(requireSupabase(), invitation!.invitationId),
    enabled: Boolean(invitation),
    refetchInterval: (query) =>
      !query.state.data || query.state.data.status === 'pending' ? 5_000 : false,
  });

  const refreshLists = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.invitations(businessId) });

  const revoke = useMutation({
    mutationFn: () => revokeInvitation(requireSupabase(), invitation!.invitationId),
    onSuccess: async () => {
      setConfirmRevoke(false);
      await refreshLists();
    },
  });

  const regenerate = useMutation({
    mutationFn: async (stillValid: boolean) => {
      const previous = invitation!;
      // Retire the old code first so two valid codes never float around unnoticed.
      if (stillValid) {
        await revokeInvitation(requireSupabase(), previous.invitationId);
      }
      const created = await createLinkInvitation(requireSupabase(), {
        businessId: previous.businessId,
        locationId: previous.locationId,
      });
      return { ...previous, ...created };
    },
    onSuccess: async (next) => {
      setStored(next);
      setConfirmRevoke(false);
      setCopied(null);
      revoke.reset();
      await refreshLists();
    },
  });

  const link = useMemo(
    () => (invitation && baseUrl ? buildPublicInviteLink(baseUrl, invitation.token) : null),
    [invitation, baseUrl],
  );

  if (!membership) return <LoadingState fill />;

  if (!baseUrl) {
    return (
      <Screen edges={['bottom']} testID="screen-invite-qr">
        <Notice tone="danger" message={t('invitations.noWebUrl')} testID="invite-qr-no-url" />
      </Screen>
    );
  }

  if (!invitation || !link) {
    return (
      <Screen edges={['bottom']} centered testID="screen-invite-qr-missing">
        <EmptyState
          icon="qr-code-outline"
          title={t('invitations.qrTitle')}
          message={t('invitations.qrShownOnce')}
          action={{
            label: t('invitations.newQr'),
            onPress: () => router.replace({ pathname: '/invite-member', params: { method: 'qr' } }),
          }}
        />
      </Screen>
    );
  }

  const displayStatus: InvitationDisplayStatus = invitationDisplayStatus(
    {
      status: status.data?.status ?? 'pending',
      expiresAt: status.data?.expiresAt ?? invitation.expiresAt,
    },
    now,
  );
  const usable = displayStatus === 'pending';
  const remaining = timeRemaining(invitation.expiresAt, now);
  const validUntil = new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: membership.timezone,
  }).format(new Date(invitation.expiresAt));

  // One column at every width: the code is the point of this screen, so give it room.
  const contentWidth = Math.min(width, layout.maxContentWidth) - layout.screenPaddingHorizontal * 2;
  const qrSize = Math.max(180, Math.min(340, contentWidth - 48));
  const exportSvg = () =>
    qrSvg(encodeQr(link), {
      moduleSize: 10,
      title: t('invitations.qrPrintHeading', { business: invitation.businessName }),
    });
  const canNativeShare =
    Platform.OS !== 'web' || (typeof navigator !== 'undefined' && 'share' in navigator);

  const statusMessage =
    displayStatus === 'accepted'
      ? status.data?.acceptedByName
        ? t('invitations.qrUsed', { name: status.data.acceptedByName })
        : t('invitations.qrUsedSomeone')
      : displayStatus === 'revoked'
        ? t('invitations.qrRevoked')
        : displayStatus === 'expired'
          ? t('invitations.qrExpired')
          : null;

  return (
    <Screen edges={['bottom']} testID="screen-invite-qr">
      <View style={styles.layout}>
        <Card padding="lg">
          <View style={styles.qrColumn}>
            <AppText variant="heading" align="center" testID="invite-qr-business">
              {invitation.businessName}
            </AppText>
            {invitation.locationName ? (
              <AppText tone="secondary" align="center">
                {t('invitations.atLocation', { location: invitation.locationName })}
              </AppText>
            ) : null}
            <View style={styles.badge} testID="invite-qr-status-badge">
              <Badge label={t(STATUS_LABEL[displayStatus])} tone={STATUS_TONE[displayStatus]} />
            </View>
            <View style={[styles.qrFrame, !usable && styles.qrInactive]}>
              <QrCode
                testID="invite-qr-code"
                value={link}
                size={qrSize}
                accessibilityLabel={t('invitations.qrScanHint', {
                  business: invitation.businessName,
                })}
              />
            </View>
            {usable ? (
              <AppText variant="caption" tone="secondary" align="center">
                {t('invitations.qrScanHint', { business: invitation.businessName })}
              </AppText>
            ) : null}
            {usable && remaining ? (
              <AppText variant="label" align="center" testID="invite-qr-remaining">
                {t('invitations.expiresIn', remaining)}
              </AppText>
            ) : null}
            <AppText variant="caption" tone="muted" align="center">
              {t('invitations.validUntil', { date: validUntil })}
            </AppText>
          </View>
        </Card>

        <View style={styles.actions}>
          {statusMessage ? (
            <Notice
              tone={displayStatus === 'accepted' ? 'success' : 'warning'}
              message={statusMessage}
              testID="invite-qr-status"
            />
          ) : null}
          {revoke.isError || regenerate.isError ? (
            <Notice tone="danger" message={t(errorKey(revoke.error ?? regenerate.error))} />
          ) : null}

          {usable ? (
            <>
              <Card variant="outlined">
                <AppText variant="caption" tone="secondary" selectable testID="invite-qr-link">
                  {link}
                </AppText>
              </Card>
              <Button
                testID="invite-qr-copy"
                label={copied === 'copied' ? t('invitations.copied') : t('invitations.copyLink')}
                icon={copied === 'copied' ? 'checkmark' : 'copy-outline'}
                fullWidth
                onPress={async () => {
                  const result = await exporter.copyLink(link).catch(() => 'failed' as const);
                  if (result !== 'shared') setCopied(result);
                }}
              />
              {copied === 'failed' ? (
                <Notice tone="warning" message={t('invitations.copyFailed')} />
              ) : null}
              {canNativeShare ? (
                <Button
                  testID="invite-qr-share"
                  label={t('invitations.share')}
                  icon="share-outline"
                  variant="secondary"
                  fullWidth
                  onPress={() =>
                    Share.share({
                      message: t('invitations.qrShareMessage', {
                        business: invitation.businessName,
                        link,
                      }),
                    }).catch(() => undefined)
                  }
                />
              ) : null}
              {exporter.isWeb ? (
                <View style={styles.row}>
                  <Button
                    testID="invite-qr-download"
                    label={t('invitations.downloadPng')}
                    icon="download-outline"
                    variant="secondary"
                    style={styles.rowButton}
                    onPress={() =>
                      void exporter.downloadPng(
                        exportSvg(),
                        qrFileName(invitation.businessName, now.toISOString(), 'png'),
                      )
                    }
                  />
                  <Button
                    testID="invite-qr-download-svg"
                    label={t('invitations.downloadSvg')}
                    icon="code-download-outline"
                    variant="secondary"
                    style={styles.rowButton}
                    onPress={() =>
                      exporter.downloadSvg(
                        exportSvg(),
                        qrFileName(invitation.businessName, now.toISOString(), 'svg'),
                      )
                    }
                  />
                  <Button
                    testID="invite-qr-print"
                    label={t('invitations.print')}
                    icon="print-outline"
                    variant="secondary"
                    style={styles.rowButton}
                    onPress={() =>
                      exporter.print(
                        buildQrPrintHtml({
                          svg: exportSvg(),
                          heading: t('invitations.qrPrintHeading', {
                            business: invitation.businessName,
                          }),
                          body: t('invitations.qrPrintBody'),
                          validity: t('invitations.validUntil', { date: validUntil }),
                          lang: locale,
                        }),
                      )
                    }
                  />
                </View>
              ) : null}
            </>
          ) : null}

          <Button
            testID="invite-qr-new"
            label={t('invitations.newQr')}
            icon="refresh"
            variant={usable ? 'ghost' : 'primary'}
            fullWidth
            loading={regenerate.isPending}
            onPress={() => regenerate.mutate(usable)}
          />

          {usable ? (
            confirmRevoke ? (
              <Card variant="tonal">
                <View style={styles.confirm}>
                  <AppText>{t('invitations.revokeQrConfirm')}</AppText>
                  <View style={styles.row}>
                    <Button
                      testID="invite-qr-revoke-confirm"
                      label={t('invitations.revoke')}
                      variant="danger"
                      style={styles.rowButton}
                      loading={revoke.isPending}
                      onPress={() => revoke.mutate()}
                    />
                    <Button
                      label={t('invitations.cancel')}
                      variant="ghost"
                      style={styles.rowButton}
                      onPress={() => setConfirmRevoke(false)}
                    />
                  </View>
                </View>
              </Card>
            ) : (
              <Button
                testID="invite-qr-revoke"
                label={t('invitations.revokeQr')}
                icon="close-circle-outline"
                variant="danger"
                fullWidth
                onPress={() => setConfirmRevoke(true)}
              />
            )
          ) : null}

          <Notice tone="info" message={t('invitations.qrShownOnce')} />
          <Button
            label={t('invitations.viewAll')}
            variant="ghost"
            onPress={() => router.push('/invitations')}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  layout: {
    gap: spacing.xl,
  },
  qrColumn: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  badge: {
    alignSelf: 'center',
  },
  qrFrame: {
    marginVertical: spacing.sm,
  },
  qrInactive: {
    opacity: 0.15,
  },
  actions: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  rowButton: {
    flexGrow: 1,
  },
  confirm: {
    gap: spacing.md,
  },
});
