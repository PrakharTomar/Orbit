// Meet in the middle: everyone adds their nearest metro station once, then Orbit finds the station that's
// fairest for whoever is coming, with each person's route and a Google Maps link.
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { Member } from '../state/types';
import { LINES, LineId } from '../data/metro';
import { fairestStations, isStation, linesOf, longestTripTo, mapsLink, routeSummary, searchStations } from '../lib/meet';
import { Idea, weeklyIdeas } from '../data/ideas';
import { colors, fonts, onBright, outline, type } from '../theme';
import { Avatar, Button, Card } from './ui';
import { tr } from '../lib/i18n';

const lineName = (id: LineId) => LINES.find((l) => l.id === id)?.name ?? id;
const lineColor = (id: LineId) => LINES.find((l) => l.id === id)?.color ?? colors.inkSoft;

function LineDots({ station }: { station: string }) {
  const ids = [...new Set(linesOf(station).map((id) => lineColor(id)))];
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {ids.map((c) => (
        <View key={c} style={[styles.dot, { backgroundColor: c }]} />
      ))}
    </View>
  );
}

/** Type a station name and pick it from the list. */
export function StationPicker({ value, onChange, placeholder }: { value: string | null; onChange: (s: string | null) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(!value);
  const matches = searchStations(text);

  if (value && !editing) {
    return (
      <View style={styles.picked}>
        <LineDots station={value} />
        <Text style={[type.bodyStrong, { flex: 1 }]}>{value}</Text>
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel={`Change ${placeholder}`}>
          <Text style={styles.link}>{tr('Change')}</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {matches.length > 0 && (
        <View style={styles.list}>
          {matches.map((s, i) => (
            <Pressable
              key={s}
              onPress={() => {
                onChange(s);
                setText('');
                setEditing(false);
              }}
              style={[styles.option, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}
              accessibilityRole="button"
            >
              <LineDots station={s} />
              <Text style={type.body}>{s}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {text.length > 1 && matches.length === 0 && <Text style={type.small}>{tr('No station by that name.')}</Text>}
      {value && (
        <Pressable onPress={() => setEditing(false)} accessibilityRole="button">
          <Text style={styles.link}>{tr('Keep {0}', value)}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Your home and work stations, for the Settings page. */
export function MyStations() {
  const { me, setStations, busy } = useStore();
  const [home, setHome] = useState<string | null>(me.homeStation ?? null);
  const [work, setWork] = useState<string | null>(me.workStation ?? null);
  const changed = home !== (me.homeStation ?? null) || work !== (me.workStation ?? null);
  return (
    <Card style={{ gap: 10 }}>
      <Text style={type.small}>{tr('Orbit uses these to find the fairest place to meet. Friends in your group can see them.')}</Text>
      <Text style={type.bodyStrong}>{tr('Nearest to home')}</Text>
      <StationPicker value={home} onChange={setHome} placeholder={tr('Home station, e.g. Saket')} />
      <Text style={type.bodyStrong}>{tr('Nearest to work or college')}</Text>
      <StationPicker value={work} onChange={setWork} placeholder={tr('Work station, e.g. Cyber City')} />
      {changed && (
        <Button
          label={busy ? tr('Saving…') : tr('Save stations')}
          small
          disabled={busy}
          onPress={() => setStations(home, work)}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
    </Card>
  );
}

type From = 'home' | 'work';
const stationOf = (m: Member, from: From) => (from === 'home' ? m.homeStation : m.workStation) ?? (from === 'work' ? m.homeStation : null) ?? null;

/** The Plans tab card: pick who's coming, see the fairest station and everyone's route. */
export function MeetCard({ onPlan }: { onPlan: (station: string) => void }) {
  const { members, me, setStations, busy } = useStore();
  const [from, setFrom] = useState<From>('home');
  const [left, setLeft] = useState<Set<string>>(new Set()); // people left out of this meet-up
  const [pick, setPick] = useState(0);

  const withStation = members.filter((m) => isStation(stationOf(m, from)));
  const missing = members.filter((m) => !isStation(stationOf(m, from)));
  const coming = withStation.filter((m) => !left.has(m.id));
  const key = coming.map((m) => `${m.id}:${stationOf(m, from)}`).join('|');
  const options = useMemo(
    () => (coming.length >= 2 ? fairestStations(Object.fromEntries(coming.map((m) => [m.id, stationOf(m, from)!]))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );
  const meet = options[Math.min(pick, options.length - 1)];

  if (!isStation(me.homeStation)) {
    return (
      <Card tint={colors.tintSky} style={{ gap: 10 }}>
        <Text style={type.heading}>{tr('Meet in the middle')}</Text>
        <Text style={type.body}>{tr('Add the metro station nearest your home. Orbit then finds the fairest place for the group to meet.')}</Text>
        <StationPicker value={null} onChange={(s) => s && setStations(s, me.workStation ?? null)} placeholder={tr('Your home station, e.g. Saket')} />
        {busy && <Text style={type.small}>{tr('Saving…')}</Text>}
      </Card>
    );
  }

  return (
    <Card tint={colors.tintSky} style={{ gap: 12 }}>
      <Text style={type.heading}>{tr('Meet in the middle')}</Text>
      <View style={styles.segment}>
        {(['home', 'work'] as From[]).map((f, i) => (
          <Pressable
            key={f}
            onPress={() => {
              setFrom(f);
              setPick(0);
            }}
            style={[styles.segBtn, i === 0 && styles.segDivider, from === f && { backgroundColor: colors.sky }]}
            accessibilityRole="button"
            accessibilityState={{ selected: from === f }}
          >
            <Text style={[styles.segText, from === f && { color: onBright }]}>{f === 'home' ? tr('From home') : tr('From work')}</Text>
          </Pressable>
        ))}
      </View>

      <View>
        <Text style={[type.small, { marginBottom: 6 }]}>{tr('Who’s coming? Tap to leave someone out.')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {withStation.map((m) => {
            const out = left.has(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => {
                  setLeft((s) => {
                    const n = new Set(s);
                    if (n.has(m.id)) n.delete(m.id);
                    else n.add(m.id);
                    return n;
                  });
                  setPick(0);
                }}
                style={{ opacity: out ? 0.35 : 1, alignItems: 'center', width: 52 }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !out }}
                accessibilityLabel={m.id === me.id ? 'You' : m.name}
              >
                <Avatar member={m} size={38} />
                <Text style={styles.tiny} numberOfLines={1}>
                  {m.id === me.id ? tr('You') : m.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {missing.length > 0 && (
          <Text style={[type.small, { marginTop: 6 }]}>
            {tr(
              '{0} {1} added a {2} station yet (⚙️ Settings).',
              missing.map((m) => (m.id === me.id ? 'You' : m.name)).join(', '),
              missing.length === 1 ? tr('hasn’t') : tr('haven’t'),
              from
            )}
          </Text>
        )}
      </View>

      {!meet ? (
        <Text style={type.body}>{tr('Pick at least two people with a station to find a meeting point.')}</Text>
      ) : (
        <View style={styles.result}>
          <Text style={type.small}>{tr('Fairest station')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <LineDots station={meet.station} />
            <Text style={[type.title, { flex: 1 }]}>{meet.station}</Text>
          </View>
          <Text style={type.body}>{tr('Everyone’s there within about {0} minutes.', meet.longest)}</Text>
          <View style={{ gap: 10, marginTop: 4 }}>
            {coming.map((m) => {
              const r = meet.routes[m.id];
              if (!r) return null;
              return (
                <View key={m.id} style={{ flexDirection: 'row', gap: 10 }}>
                  <Avatar member={m} size={30} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{tr('{0}, {1} min', m.id === me.id ? tr('You') : m.name, r.minutes)}</Text>
                    <Text style={type.small}>{tr('From {0}: {1}', r.from, routeSummary(r, lineName))}</Text>
                    {r.legs.length > 0 && (
                      <Pressable onPress={() => Linking.openURL(mapsLink(r.from, meet.station))} accessibilityRole="link">
                        <Text style={styles.link}>{tr('Route in Google Maps')}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
          {options.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4 }}>
              <Text style={type.small}>{tr('Also fair:')}</Text>
              {options.map((o, i) =>
                o.station === meet.station ? null : (
                  <Pressable key={o.station} onPress={() => setPick(i)} style={styles.alt} accessibilityRole="button">
                    <Text style={styles.altText}>{tr('{0}, {1} min', o.station, o.longest)}</Text>
                  </Pressable>
                )
              )}
            </View>
          )}
          <Button label={tr('Plan something here')} small onPress={() => onPlan(meet.station)} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: colors.ink },
  picked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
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
    paddingVertical: 11,
  },
  list: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 14, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  segment: {
    flexDirection: 'row',
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  segBtn: { flex: 1, paddingVertical: 9, alignItems: 'center' },
  segDivider: { borderRightWidth: 2, borderRightColor: colors.ink },
  segText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  tiny: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.ink, marginTop: 2 },
  result: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, padding: 14, gap: 4 },
  idea: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, padding: 12, gap: 2 },
  alt: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.paper },
  altText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
});

/** Three ideas for this week, each with how far the furthest of you would travel. */
export function IdeasCard({ onPlan }: { onPlan: (idea: Idea) => void }) {
  const { group, today, members } = useStore();
  const ideas = weeklyIdeas(group?.id ?? 'group', today);
  const homes = members.map((m) => m.homeStation).filter((s): s is string => isStation(s));
  return (
    <Card tint={colors.tintCream} style={{ gap: 12 }}>
      <Text style={type.heading}>{tr('Ideas for this week')}</Text>
      {ideas.map((idea) => {
        const far = longestTripTo(homes, idea.station);
        return (
          <View key={idea.title} style={styles.idea}>
            <Text style={type.small}>
              {tr('{0}, near {1}{2}', idea.kind, idea.station, far !== null && homes.length > 1 ? tr('. Furthest of you: about {0} min', far) : '')}
            </Text>
            <Text style={type.bodyStrong}>{idea.title}</Text>
            <Text style={type.body}>{idea.blurb}</Text>
            <Button label={tr('Plan it')} small variant="secondary" onPress={() => onPlan(idea)} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
          </View>
        );
      })}
      <Text style={type.small}>{tr('New ideas every Monday.')}</Text>
    </Card>
  );
}
