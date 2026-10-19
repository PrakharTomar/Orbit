// Hum It: hum a song for up to 15 seconds and type its name (kept secret). Guess everyone else's.
import React, { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useStore } from '../../state/store';
import { GameEntry } from '../../state/types';
import { guessMatches } from '../../state/gameDerive';
import { colors, type } from '../../theme';
import { Avatar, Button, Chip } from '../ui';
import { PlayButton, Recorder } from '../Voice';
import { gameStyles, useMembers } from './shared';

const MAX_HUM_MS = 15_000;

export function HumIt() {
  const { gameState, me, playEntry, voiceSupported, revealed, revealSecret, today } = useStore();
  const { entries } = gameState;
  const [song, setSong] = useState('');
  const [again, setAgain] = useState(false);

  const hums = entries.filter((e) => e.gameId === 'hum-it' && e.value);
  const mine = hums.find((e) => e.memberId === me.id);
  const others = hums.filter((e) => e.memberId !== me.id);
  const key = (author: string) => `hum-it|${author}|${today}`;

  useEffect(() => {
    const guessed = others.filter((h) => entries.some((e) => e.gameId === `hum-it:guess:${h.memberId}` && e.memberId === me.id));
    const need = [...(mine ? [me.id] : []), ...guessed.map((h) => h.memberId)].filter((a) => !(key(a) in revealed));
    for (const a of need) revealSecret('hum-it', a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries]);

  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      {!voiceSupported ? (
        <Text style={type.body}>Humming works in the Orbit app on your phone. You can still guess friends’ hums there too.</Text>
      ) : mine && !again ? (
        <View style={gameStyles.row}>
          <PlayButton playKey={`hum-${me.id}`} url={mine.audioUrl} label="your hum" />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>Your hum is in</Text>
            <Text style={type.small}>{revealed[key(me.id)] ? `Song: ${revealed[key(me.id)]}` : 'Friends are guessing.'}</Text>
          </View>
          <Button label="Redo" small variant="secondary" onPress={() => setAgain(true)} />
        </View>
      ) : (
        <Recorder
          maxMs={MAX_HUM_MS}
          intro="Hum any song for up to 15 seconds. No words allowed!"
          sendLabel="Send hum"
          canSend={song.trim().length > 0}
          onCancel={mine ? () => setAgain(false) : undefined}
          onSend={async (uri, ms) => {
            const ok = await playEntry({ gameId: 'hum-it', audio: { uri, ms }, secret: song.trim(), toast: mine ? undefined : '+10  Hum sent!' });
            if (ok) {
              setAgain(false);
              setSong('');
            }
          }}
        >
          <TextInput
            value={song}
            onChangeText={setSong}
            maxLength={80}
            placeholder="Which song was it? (only you see this)"
            placeholderTextColor={colors.inkSoft}
            style={gameStyles.input}
          />
        </Recorder>
      )}

      {others.length === 0 ? (
        <Text style={type.small}>No hums from friends yet.</Text>
      ) : (
        <>
          <Text style={type.small}>Guess the song</Text>
          {others.map((h) => (
            <HumRow key={h.memberId} hum={h} />
          ))}
        </>
      )}
    </View>
  );
}

function HumRow({ hum }: { hum: GameEntry }) {
  const { gameState, me, playEntry, busy, revealed, revealSecret, today, practice } = useStore();
  const { byId } = useMembers();
  const [draft, setDraft] = useState('');
  const author = byId(hum.memberId);
  const myGuess = gameState.entries.find((e) => e.gameId === `hum-it:guess:${hum.memberId}` && e.memberId === me.id)?.value ?? null;
  const answer = revealed[`hum-it|${hum.memberId}|${today}`];
  const right = myGuess && answer ? guessMatches(myGuess, answer) : null;

  return (
    <View style={{ gap: 8 }}>
      <View style={gameStyles.row}>
        <Avatar member={author} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{author.name}</Text>
          {practice && !hum.audioUrl && <Text style={type.small}>Practice hum, no sound</Text>}
        </View>
        <PlayButton playKey={`hum-${hum.memberId}`} url={hum.audioUrl} label={`${author.name}'s hum`} />
      </View>
      {myGuess === null ? (
        <View style={gameStyles.row}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={80}
            placeholder="Song name"
            placeholderTextColor={colors.inkSoft}
            style={[gameStyles.input, { flex: 1 }]}
          />
          <Button
            label="Guess"
            small
            disabled={busy || !draft.trim()}
            onPress={async () => {
              if (await playEntry({ gameId: `hum-it:guess:${hum.memberId}`, value: draft.trim() })) await revealSecret('hum-it', hum.memberId);
            }}
          />
        </View>
      ) : (
        <View style={gameStyles.row}>
          <Text style={[type.body, { flex: 1 }]}>
            You said “{myGuess}”.{answer ? ` It was ${answer}.` : ''}
          </Text>
          {right !== null && <Chip label={right ? 'Got it!' : 'Nope'} color={right ? colors.mint : colors.tintRed} />}
        </View>
      )}
    </View>
  );
}
