// Today: the home screen. Post your photo, see the group's day, play the game of the day, answer the daily question.
import React, { useRef, useState } from 'react';
import { useScrollTopOnVisit } from '../lib/tabVisit';
import { Image, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View, ViewInstance } from 'react-native';
import { OrbitRing } from '../components/OrbitRing';
import { Collage } from '../components/Collage';
import { GameCard } from '../components/GameCard';
import { Grid } from '../components/Grid';
import { TodayChecklist, TodaySection, useTodayProgress } from '../components/TodayChecklist';
import { Confetti } from '../components/Confetti';
import { BirthdayBanner } from '../components/Birthdays';
import { ThrowbackCard } from '../components/Throwback';
import { MemoriesCard } from '../components/Memories';
import { DropInsSection } from '../components/DropIns';
import { TalkSection } from '../components/TalkSignals';
import { QuickActions } from '../components/QuickActions';
import { PhotoSheet, ReactionPills } from '../components/Reactions';
import { ChevronDown } from '../components/Icons';
import { isGridGame } from '../lib/daily';
import { hasPlayed } from '../state/gameDerive';
import { Avatar, Button, Card, Chip, SectionTitle } from '../components/ui';
import { CameraIcon } from '../components/Icons';
import { pickPhoto } from '../lib/pickPhoto';
import { daysUntil } from '../lib/dates';
import { useStore } from '../state/store';
import { Member, planStatus, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, outline, type } from '../theme';
import { tr } from '../lib/i18n';

function todayLabel() {
  return new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function TodayScreen() {
  const { members, me, postPhoto, busy, yesterday, gameState, today } = useStore();
  const posted = Boolean(me.photo);
  const { done: doneToday } = useTodayProgress(); // any one of the three keeps the streak
  const scroll = useRef<ScrollViewInstance>(null);
  useScrollTopOnVisit(scroll);
  // Jump targets are measured when tapped, since photos and games change size as they load.
  const spots = { photo: useRef<ViewInstance>(null), game: useRef<ViewInstance>(null), question: useRef<ViewInstance>(null) };
  const offset = useRef(0);
  const [burst, setBurst] = useState(0);
  const [more, setMore] = useState(false);
  const [viewing, setViewing] = useState<Member | null>(null);
  const jump = (s: TodaySection) => {
    const target = spots[s].current;
    const list = scroll.current as unknown as ViewInstance | null;
    if (!target || !list) return;
    list.measure((_x, _y, _w, _h, _px, listTop) =>
      target.measure((_a, _b, _c, _d, _e, top) => scroll.current?.scrollTo({ y: Math.max(0, offset.current + top - listTop - 12), animated: true }))
    );
  };

  async function onPost() {
    const uri = await pickPhoto();
    if (uri) await postPhoto(uri);
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
      >
        <Text style={type.small}>{todayLabel()}</Text>
        <Text style={[type.hero, { marginTop: 2 }]}>{posted ? tr('You’re in orbit today') : tr('Your tile is still empty')}</Text>
        <BirthdayBanner />
        <DropInsSection />
        <TalkSection />

        <TodayChecklist onJump={jump} onAllDone={() => setBurst((b) => b + 1)} />

        <View style={{ marginVertical: 8 }}>
          <OrbitRing members={members} meId={me.id} />
        </View>

        <Button
          label={busy ? tr('Uploading…') : posted ? tr('Change today’s photo') : tr('Post today’s photo')}
          variant={posted ? 'secondary' : 'primary'}
          icon={<CameraIcon color={posted ? colors.ink : colors.onAccent} />}
          onPress={onPost}
          disabled={busy}
        />
        <Text style={[type.small, styles.center]}>
          {posted
            ? tr('Posted at {0}. The collage builds itself at midnight.', me.postedAt)
            : doneToday > 0
              ? tr('Your streak is safe today. Post a photo for this week’s collage!')
              : me.streak
                ? tr('Do any one of today’s 3 things to keep your {0}-day streak.', me.streak)
                : tr('Do any one of today’s 3 things to start your streak.')}
        </Text>

        <QuickActions />

        <View style={styles.section} ref={spots.photo} collapsable={false}>
          <SectionTitle title={tr('Today’s photos')} />
          {!posted && members.length > 1 && <Text style={[type.body, { marginBottom: 12 }]}>{tr('Post yours to unblur everyone else’s.')}</Text>}
          <Grid columns={2} gap={10} aspect={5 / 4}>
            {members.map((m) => (
              <PhotoTile key={m.id} member={m} isMe={m.id === me.id} locked={!posted && m.id !== me.id} onOpen={() => setViewing(m)} />
            ))}
          </Grid>
          {members.length === 1 && <Text style={[type.small, { marginTop: 10 }]}>{tr('Invite friends from the Us tab to fill this grid.')}</Text>}
        </View>

        <ThrowbackCard />
        <MemoriesCard />

        <View style={styles.section} ref={spots.game} collapsable={false}>
          <SectionTitle title={tr('Game of the day')} action={<GameChip />} />
          <GameCard key={gameState.game.id} />
        </View>

        <View ref={spots.question} collapsable={false}>
          <DailyQuestion />
        </View>

        {/* Less urgent things fold away so Today stays short. */}
        <Pressable onPress={() => setMore((m) => !m)} style={styles.more} accessibilityRole="button" accessibilityState={{ expanded: more }}>
          <Text style={type.bodyStrong}>{more ? tr('Show less') : tr('Yesterday’s collage and coming up')}</Text>
          <View style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }}>
            <ChevronDown />
          </View>
        </Pressable>

        {more && (
          <>
            <Countdowns />
            {yesterday.length > 0 ? (
              <View style={styles.section}>
                <SectionTitle title={tr('Yesterday')} />
                <Card style={{ padding: 10 }}>
                  <Collage photos={yesterday} />
                  <Text style={[type.small, { marginTop: 8, marginLeft: 4 }]}>
                    {tr('{0} of {1} posted.{2}', yesterday.length, members.length, yesterday.length === members.length ? tr(' Full house!') : '')}
                  </Text>
                </Card>
              </View>
            ) : (
              <Text style={[type.small, { marginTop: 12 }]}>{tr('No collage from yesterday.')}</Text>
            )}
          </>
        )}
      </ScrollView>
      <Confetti burst={burst} />
      {viewing && <PhotoSheet member={members.find((m) => m.id === viewing.id) ?? viewing} onClose={() => setViewing(null)} />}
    </View>
  );
}

function GameChip() {
  const { gameState, me } = useStore();
  if (isGridGame(gameState.game.id)) return <Chip label={`${gameState.myCells.filter(Boolean).length}/9`} color={colors.sun} />;
  const played = hasPlayed(gameState.game, gameState.progress, me.id);
  return <Chip label={played ? tr('Played') : tr('Not played')} color={played ? colors.mint : colors.card} />;
}

function PhotoTile({ member, isMe, locked, onOpen }: { member: Member; isMe: boolean; locked: boolean; onOpen: () => void }) {
  const { reactions, me, blocked } = useStore();
  if (blocked.includes(member.id)) {
    return (
      <View style={[styles.tile, styles.tileEmpty]}>
        <Text style={[type.small, { textAlign: 'center' }]}>{tr('Hidden (you blocked {0})', member.name)}</Text>
        <Chip label={member.name} color={member.color} style={styles.tileChip} />
      </View>
    );
  }
  if (!member.photo) {
    return (
      <View style={[styles.tile, styles.tileEmpty]}>
        <Text style={[type.small, { textAlign: 'center' }]}>{isMe ? tr('Your photo goes here') : tr('{0} hasn’t posted yet', member.name)}</Text>
        <Chip label={isMe ? tr('You') : member.name} color={member.color} style={styles.tileChip} />
      </View>
    );
  }
  return (
    <Pressable
      style={styles.tile}
      disabled={locked}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={locked ? `${member.name}'s photo, blurred until you post` : `Open ${isMe ? 'your' : `${member.name}'s`} photo`}
    >
      <Image source={member.photo} style={styles.tileImg} blurRadius={locked ? 22 : 0} />
      <Chip label={isMe ? tr('You') : member.name} color={member.color} style={styles.tileChip} />
      {!locked && <Text style={styles.tileTime}>{member.postedAt}</Text>}
      {!locked && member.postId && (
        <View style={styles.tileReacts}>
          <ReactionPills list={reactions[`post:${member.postId}`]} meId={me.id} light />
        </View>
      )}
    </Pressable>
  );
}

function DailyQuestion() {
  const { question, answer, answers, answerQuestion, members, me, busy } = useStore();
  const [draft, setDraft] = useState('');
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  return (
    <View style={styles.section}>
      <SectionTitle title={tr('Daily question')} />
      <Card tint={colors.violetSoft}>
        <Text style={type.heading}>{question}</Text>
        {answer === null ? (
          <>
            <Text style={[type.small, { marginTop: 6 }]}>{tr('Answer to see what everyone said.')}</Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              maxLength={280}
              placeholder={tr('Your answer')}
              placeholderTextColor={colors.inkSoft}
              style={styles.input}
            />
            <Button
              label={tr('Send answer')}
              small
              disabled={busy || !draft.trim()}
              onPress={() => answerQuestion(draft.trim())}
              style={{ alignSelf: 'flex-start' }}
            />
          </>
        ) : (
          <View style={{ marginTop: 12, gap: 12 }}>
            {answers.map((a) => (
              <View key={a.memberId} style={styles.answerRow}>
                <Avatar member={byId(a.memberId)} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{a.memberId === me.id ? tr('You') : byId(a.memberId).name}</Text>
                  <Text style={type.body}>{a.text}</Text>
                </View>
              </View>
            ))}
            {answers.length === 1 && <Text style={type.small}>{tr('Nobody else has answered yet. Their answers appear here as they come in.')}</Text>}
          </View>
        )}
      </Card>
    </View>
  );
}

function Countdowns() {
  const { reminders, plans } = useStore();
  const now = Date.now();
  const live = plans.filter((p) => planStatus(p, now) !== 'burned' && now - p.createdAt < 7 * 86400000).slice(0, 2);
  const items = [
    ...live.map((p) => ({ id: p.id, label: `${p.title}, ${p.when}`, hot: true })),
    ...reminders.map((r) => {
      const d = daysUntil(r.dueDate);
      return { id: r.id, label: d === 0 ? `${r.title} today` : `${r.title} in ${d} day${d === 1 ? '' : 's'}`, hot: false };
    }),
  ];
  if (!items.length) return null;
  return (
    <View style={styles.section}>
      <SectionTitle title={tr('Coming up')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
        {items.map((it) => (
          <Chip key={it.id} label={it.label} color={it.hot ? colors.pink : colors.card} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  center: { textAlign: 'center', marginTop: 10 },
  more: {
    marginTop: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.card,
  },
  section: { marginTop: 28 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flex: 1,
    borderRadius: 18,
    borderWidth: outline,
    borderColor: colors.ink,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  // The name chip sits at the bottom, so the words keep clear of it.
  tileEmpty: { borderStyle: 'dashed', backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', padding: 14, paddingBottom: 48 },
  tileImg: { width: '100%', height: '100%' },
  tileChip: { position: 'absolute', left: 8, bottom: 8 },
  tileReacts: { position: 'absolute', right: 6, bottom: 8, maxWidth: '55%' },
  tileTime: {
    position: 'absolute',
    right: 8,
    top: 8,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.card,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 12,
    marginBottom: 12,
  },
  answerRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
});
