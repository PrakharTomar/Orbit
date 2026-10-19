// Group admin and safety: the members list (block, report, and for admins: remove and promote),
// renaming the group, resetting the invite code, and reviewing reports.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { Report, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, type } from '../theme';
import { Avatar, Button, Card, Chip } from './ui';
import { tr } from '../lib/i18n';

const REASONS = ['Spam', 'Hurtful or bullying', 'Inappropriate photo', 'Something else'];

/** Pick a reason and send a report to the group's admins. */
export function ReportPanel({ kind, targetId, onDone }: { kind: Report['kind']; targetId: string; onDone: () => void }) {
  const { report, busy } = useStore();
  return (
    <View style={{ gap: 8 }}>
      <Text style={type.small}>{tr('What’s wrong? Only the group admins see reports.')}</Text>
      <View style={styles.wrap}>
        {REASONS.map((r) => (
          <Pressable
            key={r}
            disabled={busy}
            onPress={async () => {
              await report(kind, targetId, r);
              onDone();
            }}
            style={styles.chip}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>{tr(r)}</Text>
          </Pressable>
        ))}
        <Pressable onPress={onDone} style={styles.chip} accessibilityRole="button">
          <Text style={[styles.chipText, { color: colors.inkSoft }]}>{tr('Cancel')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function GroupSection() {
  const { members, me, isAdmin, group, renameGroup, resetInvite, removeMember, makeAdmin, blocked, block, reports, resolveReport, busy } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [name, setName] = useState(group?.name ?? '');
  const [confirmReset, setConfirmReset] = useState(false);
  const nameOf = (id: string) => (id === me.id ? 'You' : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const openReports = reports.filter((r) => !r.resolved);

  return (
    <View style={{ gap: 10 }}>
      {isAdmin && (
        <Card style={{ gap: 10 }}>
          <Text style={type.bodyStrong}>{tr('You’re an admin')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={40}
              placeholder={tr('Group name')}
              placeholderTextColor={colors.inkSoft}
              style={styles.input}
            />
            <Button
              label={tr('Rename')}
              small
              disabled={busy || !name.trim() || name.trim() === group?.name}
              onPress={() => renameGroup(name.trim())}
            />
          </View>
          {confirmReset ? (
            <View style={{ gap: 8 }}>
              <Text style={type.small}>{tr('The current code stops working. Members already in the group stay.')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  label={tr('Reset code')}
                  small
                  disabled={busy}
                  onPress={async () => {
                    await resetInvite();
                    setConfirmReset(false);
                  }}
                />
                <Button label={tr('Keep it')} small variant="secondary" onPress={() => setConfirmReset(false)} />
              </View>
            </View>
          ) : (
            <Pressable onPress={() => setConfirmReset(true)} accessibilityRole="button">
              <Text style={styles.link}>{tr('Reset the invite code (if it got shared too widely)')}</Text>
            </Pressable>
          )}
        </Card>
      )}

      {isAdmin && openReports.length > 0 && (
        <Card tint={colors.tintRed} style={{ gap: 10 }}>
          <Text style={type.bodyStrong}>{tr('Reports to review ({0})', openReports.length)}</Text>
          {openReports.map((r) => (
            <View key={r.id} style={{ gap: 4 }}>
              <Text style={type.body}>
                {tr(
                  '{0} reported a {1}{2}: {3}',
                  nameOf(r.reporterId),
                  r.kind === 'post' ? tr('photo') : r.kind,
                  r.kind === 'member' ? ` (${nameOf(r.targetId)})` : '',
                  tr(r.reason)
                )}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label={tr('Done')} small variant="secondary" disabled={busy} onPress={() => resolveReport(r.id)} />
              </View>
            </View>
          ))}
          <Text style={type.small}>{tr('Remove a message by pressing and holding it in the chat, or remove a member below.')}</Text>
        </Card>
      )}

      <Card style={{ gap: 4, paddingVertical: 8 }}>
        {members.map((m) => {
          const isMe = m.id === me.id;
          const isBlocked = blocked.includes(m.id);
          return (
            <View key={m.id} style={styles.memberBlock}>
              <Pressable
                disabled={isMe}
                onPress={() => setOpen(open === m.id ? null : m.id)}
                style={styles.memberRow}
                accessibilityRole="button"
                accessibilityState={{ expanded: open === m.id }}
              >
                <Avatar member={m} size={32} />
                <Text style={[type.bodyStrong, { flex: 1 }]}>{isMe ? tr('You') : m.name}</Text>
                {m.role === 'admin' && <Chip label={tr('Admin')} color={colors.violetSoft} />}
                {isBlocked && <Chip label={tr('Blocked')} color={colors.tintRed} />}
              </Pressable>
              {open === m.id && !isMe && (
                <View style={{ gap: 8, paddingLeft: 42, paddingBottom: 8 }}>
                  {reporting === m.id ? (
                    <ReportPanel kind="member" targetId={m.id} onDone={() => setReporting(null)} />
                  ) : (
                    <View style={styles.wrap}>
                      <Button
                        label={isBlocked ? tr('Unblock') : tr('Block')}
                        small
                        variant="secondary"
                        disabled={busy}
                        onPress={() => block(m.id, !isBlocked)}
                      />
                      <Button label={tr('Report')} small variant="secondary" onPress={() => setReporting(m.id)} />
                      {isAdmin && m.role !== 'admin' && (
                        <Button label={tr('Make admin')} small variant="secondary" disabled={busy} onPress={() => makeAdmin(m.id)} />
                      )}
                      {isAdmin && m.role !== 'admin' && (
                        <Button label={tr('Remove')} small variant="secondary" disabled={busy} onPress={() => removeMember(m.id)} />
                      )}
                    </View>
                  )}
                  {isBlocked && <Text style={type.small}>{tr('You don’t see their messages or photos, and their messages don’t notify you.')}</Text>}
                </View>
              )}
            </View>
          );
        })}
      </Card>
      <Text style={type.small}>{tr('Tap a friend to block or report them{0}.', isAdmin ? tr(', or to remove them from the group') : '')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  memberBlock: { borderBottomWidth: 1, borderBottomColor: colors.line },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
});
