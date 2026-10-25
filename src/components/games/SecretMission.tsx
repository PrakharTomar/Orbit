// Secret Mission (weekly): everyone gets a secret target and a sneaky task. Do it without getting caught,
// guess who's after you, and on Sunday all missions are revealed.
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FitPhoto } from '../FitPhoto';
import { useStore } from '../../state/store';
import { weekdayIndex } from '../../lib/dates';
import { colors, type } from '../../theme';
import { Avatar, Button, Chip } from '../ui';
import { gameStyles, MemberPicker, useMembers } from './shared';
import { tr } from '../../lib/i18n';
import { pickPhoto } from '../../lib/pickPhoto';
import { PlayButton, Recorder } from '../Voice';
import { GameEntry } from '../../state/types';

export function SecretMission() {
  const { weekly, me, playEntry, busy, today, voiceSupported } = useStore();
  const [recordingProof, setRecordingProof] = useState(false);
  const { byId, nameOf, others } = useMembers();
  const [shown, setShown] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const { mission, reveal, entries } = weekly;
  const sunday = weekdayIndex(today) === 0;

  const done = (id: string) => entries.some((e) => e.gameId === 'secret-mission' && e.memberId === id);
  // Proof (a photo or a voice note) stays hidden from everyone else until Sunday.
  const proofOf = (id: string) => entries.find((e) => e.gameId === 'secret-mission:proof' && e.memberId === id) ?? null;
  const myProof = proofOf(me.id);
  const mySpot =
    entries
      .filter((e) => e.gameId === 'secret-mission:spot' && e.memberId === me.id)
      .sort((a, b) => a.day.localeCompare(b.day))
      .pop()?.value ?? null;
  const thisWeek = reveal.length > 0 && reveal[0].weekStart === weekly.game.weekStart;
  const hunter = thisWeek ? reveal.find((r) => r.targetId === me.id)?.memberId : undefined;

  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      {!mission ? (
        <Text style={type.body}>{tr('Secret Mission needs at least two people in the group. Invite a friend from ⚙️ Settings.')}</Text>
      ) : (
        <>
          <Pressable
            onPress={() => setShown((s) => !s)}
            style={[gameStyles.option, { backgroundColor: shown ? colors.card : colors.violet, paddingVertical: 16 }]}
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Hide your mission' : 'Show your secret mission'}
          >
            {shown ? (
              <View style={{ gap: 8 }}>
                <View style={gameStyles.row}>
                  <Avatar member={byId(mission.targetId)} size={34} />
                  <Text style={[type.bodyStrong, { flex: 1 }]}>{tr('Your target: {0}', byId(mission.targetId).name)}</Text>
                </View>
                <Text style={gameStyles.big}>{mission.task}</Text>
                <Text style={type.small}>{tr('Tap to hide. Don’t get caught!')}</Text>
              </View>
            ) : (
              <Text style={[type.bodyStrong, { color: colors.onAccent, textAlign: 'center' }]}>{tr('Tap to see your secret mission')}</Text>
            )}
          </Pressable>

          <View style={{ gap: 8 }}>
            <Text style={type.bodyStrong}>{tr('Your proof')}</Text>
            <Text style={type.small}>
              {tr('Add a photo or a voice note that proves you did it (the selfie you got, the audio you recorded). Everyone sees it on Sunday.')}
            </Text>
            {myProof && <Proof entry={myProof} />}
            {recordingProof ? (
              <Recorder
                intro={tr('Record your proof, up to a minute.')}
                sendLabel={tr('Save proof')}
                onCancel={() => setRecordingProof(false)}
                onSend={async (uri, ms) => {
                  setRecordingProof(false);
                  await playEntry({ gameId: 'secret-mission:proof', audio: { uri, ms }, toast: tr('Proof saved. Revealed on Sunday.') });
                }}
              />
            ) : (
              <View style={gameStyles.row}>
                <Button
                  label={myProof?.photo ? tr('📷 Change photo') : tr('📷 Add a photo')}
                  small
                  variant="secondary"
                  disabled={busy}
                  onPress={async () => {
                    const uri = await pickPhoto();
                    if (uri) await playEntry({ gameId: 'secret-mission:proof', photoUri: uri, toast: tr('Proof saved. Revealed on Sunday.') });
                  }}
                />
                {voiceSupported && (
                  <Button
                    label={myProof?.audioUrl ? tr('🎙️ Re-record') : tr('🎙️ Voice note')}
                    small
                    variant="secondary"
                    disabled={busy}
                    onPress={() => setRecordingProof(true)}
                  />
                )}
              </View>
            )}
          </View>

          <View style={gameStyles.row}>
            {done(me.id) ? (
              <Chip label={tr('Mission done')} color={colors.mint} />
            ) : (
              <Button
                label={tr('I did it')}
                small
                disabled={busy || !myProof}
                onPress={() => playEntry({ gameId: 'secret-mission', value: 'done', toast: tr('+10  Mission done!') })}
              />
            )}
            <Text style={[type.small, { flex: 1 }]}>
              {!done(me.id) && !myProof ? tr('Add your proof first.') : tr('Missions are revealed on Sunday.')}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={type.bodyStrong}>{tr('Who do you think has you?')}</Text>
            {mySpot && !sunday ? (
              <Text style={type.body}>{tr('You think it’s {0}. Find out on Sunday.', nameOf(mySpot))}</Text>
            ) : sunday && thisWeek ? (
              <Text style={type.body}>
                {tr(
                  'It was {0}. {1}',
                  hunter ? nameOf(hunter) : tr('nobody'),
                  mySpot ? (mySpot === hunter ? tr('You caught them!') : tr('You guessed {0}.', nameOf(mySpot))) : ''
                )}
              </Text>
            ) : (
              <MemberPicker
                members={others}
                verb="Suspect"
                disabled={busy}
                selected={mySpot}
                onPick={(id) => playEntry({ gameId: 'secret-mission:spot', value: id })}
              />
            )}
          </View>
        </>
      )}

      {reveal.length > 0 &&
        (thisWeek || showPast ? (
          <View style={{ gap: 8 }}>
            <View style={gameStyles.divider} />
            <Text style={type.heading}>{thisWeek ? tr('Reveal! This week’s missions') : tr('Last week’s missions')}</Text>
            {reveal.map((r) => (
              <View key={r.memberId} style={gameStyles.row}>
                <Avatar member={byId(r.memberId)} size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>
                    {nameOf(r.memberId)} → {nameOf(r.targetId)}
                  </Text>
                  <Text style={type.small}>{r.task}</Text>
                </View>
                {thisWeek && done(r.memberId) && <Chip label={tr('Done')} color={colors.mint} />}
              </View>
            ))}
            {thisWeek &&
              reveal
                .filter((r) => proofOf(r.memberId))
                .map((r) => (
                  <View key={`proof-${r.memberId}`} style={{ gap: 4 }}>
                    <Text style={type.small}>{r.memberId === me.id ? tr('Your proof') : tr('{0}’s proof', nameOf(r.memberId))}</Text>
                    <Proof entry={proofOf(r.memberId)!} />
                  </View>
                ))}
          </View>
        ) : (
          <Pressable onPress={() => setShowPast(true)} accessibilityRole="button">
            <Text style={gameStyles.link}>{tr('See last week’s missions')}</Text>
          </Pressable>
        ))}
    </View>
  );
}

/** A mission proof: the photo, or a play button for the voice note. */
function Proof({ entry }: { entry: GameEntry }) {
  if (entry.photo)
    return <FitPhoto source={entry.photo} style={{ borderRadius: 14, borderWidth: 2, borderColor: colors.ink }} />;
  if (entry.audioUrl)
    return (
      <View style={gameStyles.row}>
        <PlayButton playKey={`proof-${entry.memberId}-${entry.day}`} url={entry.audioUrl} label={tr('proof')} />
        <Text style={type.small}>{tr('Voice note')}</Text>
      </View>
    );
  return null;
}
