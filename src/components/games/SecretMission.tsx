// Secret Mission (weekly): everyone gets a secret target and a sneaky task. Do it without getting caught,
// guess who's after you, and on Sunday all missions are revealed.
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { weekdayIndex } from '../../lib/dates';
import { colors, type } from '../../theme';
import { Avatar, Button, Chip } from '../ui';
import { gameStyles, MemberPicker, useMembers } from './shared';

export function SecretMission() {
  const { weekly, me, playEntry, busy, today } = useStore();
  const { byId, nameOf, others } = useMembers();
  const [shown, setShown] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const { mission, reveal, entries } = weekly;
  const sunday = weekdayIndex(today) === 0;

  const done = (id: string) => entries.some((e) => e.gameId === 'secret-mission' && e.memberId === id);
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
        <Text style={type.body}>Secret Mission needs at least two people in the group. Invite a friend from the Us tab.</Text>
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
                  <Text style={[type.bodyStrong, { flex: 1 }]}>Your target: {byId(mission.targetId).name}</Text>
                </View>
                <Text style={gameStyles.big}>{mission.task}</Text>
                <Text style={type.small}>Tap to hide. Don’t get caught!</Text>
              </View>
            ) : (
              <Text style={[type.bodyStrong, { color: colors.onAccent, textAlign: 'center' }]}>Tap to see your secret mission</Text>
            )}
          </Pressable>

          <View style={gameStyles.row}>
            {done(me.id) ? (
              <Chip label="Mission done" color={colors.mint} />
            ) : (
              <Button
                label="I did it"
                small
                disabled={busy}
                onPress={() => playEntry({ gameId: 'secret-mission', value: 'done', toast: '+10  Mission done!' })}
              />
            )}
            <Text style={[type.small, { flex: 1 }]}>Missions are revealed on Sunday.</Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={type.bodyStrong}>Who do you think has you?</Text>
            {mySpot && !sunday ? (
              <Text style={type.body}>You think it’s {nameOf(mySpot)}. Find out on Sunday.</Text>
            ) : sunday && thisWeek ? (
              <Text style={type.body}>
                It was {hunter ? nameOf(hunter) : 'nobody'}.{' '}
                {mySpot ? (mySpot === hunter ? 'You caught them!' : `You guessed ${nameOf(mySpot)}.`) : ''}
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
            <Text style={type.heading}>{thisWeek ? 'Reveal! This week’s missions' : 'Last week’s missions'}</Text>
            {reveal.map((r) => (
              <View key={r.memberId} style={gameStyles.row}>
                <Avatar member={byId(r.memberId)} size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>
                    {nameOf(r.memberId)} → {nameOf(r.targetId)}
                  </Text>
                  <Text style={type.small}>{r.task}</Text>
                </View>
                {thisWeek && done(r.memberId) && <Chip label="Done" color={colors.mint} />}
              </View>
            ))}
          </View>
        ) : (
          <Pressable onPress={() => setShowPast(true)} accessibilityRole="button">
            <Text style={gameStyles.link}>See last week’s missions</Text>
          </Pressable>
        ))}
    </View>
  );
}
