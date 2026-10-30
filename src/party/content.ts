// What the party games are played with: word pairs, facts, prompts, questions. Plain data, no app code,
// so the game rules can be tested on their own. (Spy Among Us word pairs also live in the database,
// which deals them; this copy is for the practice/demo mode.)
import { pickN, seeded } from './text';

// ---------------------------------------------------------------------------
// Spy Among Us: different things that are confusingly similar.
// ---------------------------------------------------------------------------
export const SPY_PAIRS: [string, string][] = [
  ['Metro', 'Train'], ['Chai', 'Coffee'], ['Samosa', 'Kachori'], ['Gulab Jamun', 'Rasgulla'], ['Zomato', 'Swiggy'],
  ['Ola', 'Uber'], ['Biryani', 'Pulao'], ['Dosa', 'Uttapam'], ['Lassi', 'Chaas'], ['Jalebi', 'Imarti'],
  ['Momos', 'Dim sum'], ['Paneer', 'Tofu'], ['Auto rickshaw', 'E-rickshaw'], ['Scooty', 'Bike'], ['Lift', 'Escalator'],
  ['Earphones', 'Headphones'], ['Sunglasses', 'Spectacles'], ['Kurta', 'Sherwani'], ['Saree', 'Lehenga'],
  ['Wedding', 'Engagement'], ['Birthday party', 'Farewell party'], ['Netflix', 'Prime Video'], ['WhatsApp', 'Telegram'],
  ['Instagram', 'Snapchat'], ['Pen', 'Pencil'], ['Gym', 'Yoga class'], ['Mall', 'Sarojini market'],
  ['Cinema hall', 'Theatre play'], ['Doctor', 'Dentist'], ['Teacher', 'Tuition sir'], ['Laptop', 'Tablet'],
  ['Cricket', 'Gully cricket'], ['Holi', 'Diwali'], ['Mango', 'Papaya'], ['Parle-G', 'Marie biscuit'], ['Maggi', 'Pasta'],
  ['Pani puri', 'Dahi puri'], ['Rajma chawal', 'Chole chawal'], ['Goa trip', 'Manali trip'],
  ['India Gate', 'Gateway of India'], ['Hostel', 'PG'], ['Exam', 'Viva'], ['Internship', 'Job interview'],
  ['Selfie', 'Group photo'], ['Ice cream', 'Kulfi'], ['Pizza', 'Garlic bread'], ['Thali', 'Buffet'], ['Umbrella', 'Raincoat'],
  ['Rickshaw', 'Tonga'], ['Bournvita', 'Horlicks'], ['Pav bhaji', 'Vada pav'], ['Lucknow', 'Kanpur'], ['Shimla', 'Mussoorie'],
  ['Ludo', 'Snakes and ladders'], ['Carrom', 'Pool'], ['Badminton', 'Tennis'], ['Swimming pool', 'Water park'],
  ['Library', 'Bookshop'], ['Hospital', 'Clinic'], ['Bank', 'ATM'], ['Fridge', 'Freezer'], ['Cooler', 'AC'],
  ['Mehendi', 'Haldi'], ['Rakhi', 'Bhai Dooj'], ['Dhaba', 'Food court'], ['Train ticket', 'Flight ticket'],
  // more (October 2026): same as migration 0038
  ['Rasmalai', 'Rabri'], ['Chole bhature', 'Puri sabzi'], ['Aloo tikki', 'Aloo patties'], ['Kathi roll', 'Shawarma'],
  ['Poha', 'Upma'], ['Idli', 'Dhokla'], ['Kadhi', 'Dal makhani'], ['Paratha', 'Kulcha'], ['Butter chicken', 'Chicken tikka'],
  ['Rooh Afza', 'Rasna'], ['Frooti', 'Maaza'], ['Coca-Cola', 'Thums Up'], ['Kurkure', 'Lays'], ['Dairy Milk', 'KitKat'],
  ['Gajar halwa', 'Kheer'], ['Ladoo', 'Barfi'], ['Cold coffee', 'Milkshake'], ['Nimbu pani', 'Jaljeera'], ['Bread pakora', 'Sandwich'],
  ['Chowmein', 'Manchurian'], ['Sugarcane juice', 'Coconut water'], ['Popcorn', 'Nachos'], ['Burger', 'Wrap'], ['Brownie', 'Cupcake'],
  ['Pastry', 'Cheesecake'], ['Makhana', 'Peanuts'], ['Sev puri', 'Bhel puri'], ['Hakka noodles', 'Fried rice'], ['Tandoori roti', 'Rumali roti'],
  ['Chocolate', 'Toffee'], ['Connaught Place', 'Khan Market'], ['Hauz Khas', 'Cyber Hub'], ['Chandni Chowk', 'Karol Bagh'],
  ['Lajpat Nagar', 'Janpath'], ['Qutub Minar', 'Red Fort'], ['Lotus Temple', 'Akshardham'], ['Noida', 'Gurgaon'], ['Dilli Haat', 'Majnu ka Tilla'],
  ['Rajiv Chowk', 'Kashmere Gate'], ['North Campus', 'South Campus'], ['Airport', 'Railway station'], ['Jaipur', 'Udaipur'],
  ['Rishikesh', 'Haridwar'], ['Kasol', 'McLeodganj'], ['Ladakh', 'Spiti'], ['Andaman', 'Maldives'], ['Mumbai', 'Bangalore'],
  ['Hotel', 'Homestay'], ['Road trip', 'Train journey'], ['Beach', 'Hill station'], ['YouTube', 'Instagram Reels'],
  ['LinkedIn', 'Naukri'], ['Google Pay', 'PhonePe'], ['Spotify', 'JioSaavn'], ['Blinkit', 'Zepto'], ['Amazon', 'Flipkart'],
  ['Myntra', 'Ajio'], ['iPhone', 'Samsung'], ['Smartwatch', 'Fitness band'], ['Power bank', 'Charger'], ['Wi-Fi', 'Hotspot'],
  ['Voice note', 'Phone call'], ['Instagram story', 'WhatsApp status'], ['Meme', 'GIF'], ['Emoji', 'Sticker'], ['Zoom call', 'Google Meet'],
  ['Excel', 'Google Sheets'], ['ChatGPT', 'Google search'], ['Password', 'OTP'], ['Screenshot', 'Screen recording'],
  ['Earbuds', 'Neckband'], ['Alarm', 'Snooze'], ['Assignment', 'Project'], ['Attendance', 'Proxy'], ['Canteen', 'Mess'],
  ['Freshers party', 'College fest'], ['Semester exam', 'Class test'], ['Notes', 'Textbook'], ['Backbencher', 'Topper'],
  ['Placement', 'Campus interview'], ['Crush', 'Best friend'], ['Breakup', 'Ghosting'], ['Situationship', 'Relationship'],
  ['Roommate', 'Flatmate'], ['Landlord', 'Warden'], ['Night out', 'Sleepover'], ['Bunk', 'Half day'], ['Gossip', 'Rumour'],
  ['Overthinking', 'Daydreaming'], ['Procrastination', 'Laziness'], ['Jet lag', 'Food coma'], ['Sunday', 'Holiday'],
  ['Monday', 'Deadline'], ['Group chat', 'Family group'], ['Vlog', 'Podcast'], ['Sangeet', 'Reception'], ['Baraat', 'Varmala'],
  ['Lohri', 'Makar Sankranti'], ['Navratri', 'Durga Puja'], ['Garba', 'Dandiya'], ['IPL', 'World Cup'], ['Kabaddi', 'Kho-kho'],
  ['Chess', 'Sudoku'], ['UNO', 'Monopoly'], ['Antakshari', 'Dumb charades'], ['Truth or dare', 'Never have I ever'],
  ['Treasure hunt', 'Escape room'], ['Bowling', 'Go-karting'], ['Trekking', 'Camping'], ['Bonfire', 'Barbecue'], ['Concert', 'DJ night'],
  ['Stand-up comedy', 'Open mic'], ['Karaoke', 'Talent show'], ['Fog', 'Smog'], ['Monsoon', 'Winter'], ['Traffic jam', 'Red light'],
  ['Pothole', 'Speed breaker'], ['Power cut', 'Wi-Fi down'], ['Pressure cooker', 'Microwave'], ['Mixer grinder', 'Juicer'],
  ['Geyser', 'Room heater'], ['Ceiling fan', 'Table fan'], ['Inverter', 'Generator'], ['Sofa', 'Bean bag'], ['Pillow', 'Cushion'],
  ['Blanket', 'Razai'], ['Slippers', 'Sandals'], ['Sneakers', 'Loafers'], ['Hoodie', 'Sweatshirt'], ['Jeans', 'Joggers'],
  ['Jacket', 'Blazer'], ['Backpack', 'Sling bag'], ['Perfume', 'Deodorant'], ['Shampoo', 'Conditioner'], ['Toothpaste', 'Mouthwash'],
  ['Salon', 'Parlour'], ['Tattoo', 'Piercing'], ['Dog', 'Cat'], ['Pigeon', 'Crow'], ['Monkey', 'Langur'], ['Cow', 'Buffalo'],
  ['Mosquito', 'Housefly'], ['Lizard', 'Cockroach'], ['Peacock', 'Parrot'], ['Tiger', 'Lion'], ['Shark', 'Whale'],
  ['Nurse', 'Compounder'], ['Police', 'Security guard'], ['Chef', 'Halwai'], ['Influencer', 'YouTuber'], ['Singer', 'Rapper'],
  ['Web series', 'Movie'], ['Doraemon', 'Shinchan'], ['Chhota Bheem', 'Motu Patlu'], ['Cartoon', 'Anime'],
];

// ---------------------------------------------------------------------------
// Bluff: weird true facts with a blank. Everyone invents a believable fake answer.
// ---------------------------------------------------------------------------
export const BLUFF_FACTS: { q: string; a: string }[] = [
  { q: 'A group of flamingos is called a ____.', a: 'flamboyance' },
  { q: 'The national animal of Scotland is the ____.', a: 'unicorn' },
  { q: 'An octopus has ____ hearts.', a: 'three' },
  { q: 'Wombat poop is shaped like ____.', a: 'cubes' },
  { q: 'Butterflies taste with their ____.', a: 'feet' },
  { q: 'A shrimp’s heart is in its ____.', a: 'head' },
  { q: 'Botanically, bananas are ____.', a: 'berries' },
  { q: 'Peanuts are not nuts. They are ____.', a: 'legumes' },
  { q: 'The dot over a small “i” is called a ____.', a: 'tittle' },
  { q: 'A day on Venus is longer than a Venus ____.', a: 'year' },
  { q: 'In Switzerland it is illegal to keep just one ____.', a: 'guinea pig' },
  { q: 'A “jiffy” is an actual unit of ____.', a: 'time' },
  { q: 'Oxford University is older than the ____ Empire.', a: 'Aztec' },
  { q: 'The Eiffel Tower gets about 15 cm taller in ____.', a: 'summer' },
  { q: 'A group of crows is called a ____.', a: 'murder' },
  { q: 'Sealed honey can stay edible for ____.', a: 'thousands of years' },
  { q: 'The shortest war in history lasted under an ____.', a: 'hour' },
  { q: 'A group of owls is called a ____.', a: 'parliament' },
  { q: 'Sea otters hold ____ while they sleep.', a: 'hands' },
  { q: 'Snakes smell with their ____.', a: 'tongue' },
  { q: 'The plastic tip at the end of a shoelace is called an ____.', a: 'aglet' },
  { q: 'A group of porcupines is called a ____.', a: 'prickle' },
  { q: 'The English word “shampoo” comes from ____.', a: 'Hindi' },
  { q: 'India’s national aquatic animal is the ____.', a: 'river dolphin' },
  { q: 'Snakes and ladders was invented in ____.', a: 'India' },
  { q: 'India’s first ATM was set up in 1987 in ____.', a: 'Mumbai' },
  { q: 'Sloths can hold their breath longer than ____.', a: 'dolphins' },
  { q: 'Cleopatra lived closer in time to the ____ than to the building of the Great Pyramid.', a: 'moon landing' },
  { q: 'Before alarm clocks, people paid “knocker-ups” to ____ on their windows.', a: 'tap' },
  { q: 'Some turtles can breathe through their ____.', a: 'bums' },
  { q: 'A group of jellyfish is called a ____.', a: 'smack' },
  { q: 'Cows have best friends and get ____ when they’re separated.', a: 'stressed' },
];

// ---------------------------------------------------------------------------
// Draw & Guess: things that are fun (and possible) to draw on a phone.
// ---------------------------------------------------------------------------
export const DRAW_WORDS = [
  'Chai', 'Auto rickshaw', 'Metro', 'Cricket bat', 'Pani puri', 'Taj Mahal', 'Selfie', 'Kite', 'Mango', 'Elephant',
  'Laptop', 'Ceiling fan', 'Traffic jam', 'Birthday cake', 'Rainbow', 'Pizza', 'Scooty', 'Diya', 'Umbrella', 'Sunglasses',
  'Camel', 'Ice cream', 'Rocket', 'Guitar', 'Football', 'Toothbrush', 'Snowman', 'Banana', 'Ghost', 'Dinosaur',
  'Mobile phone', 'Aeroplane', 'Spider', 'Cycle', 'Clock', 'Samosa', 'Peacock', 'Lion', 'Volcano', 'Mermaid',
  'Haunted house', 'Pressure cooker', 'Wedding', 'Exam', 'Monsoon', 'Headphones', 'Sleeping', 'Swimming', 'Robot', 'Pirate',
];

// ---------------------------------------------------------------------------
// Emoji Charades: ideas, if someone's stuck.
// ---------------------------------------------------------------------------
export const CHARADE_IDEAS: { kind: 'movie' | 'song'; title: string }[] = [
  ...[
    'Sholay', '3 Idiots', 'Lagaan', 'Dangal', 'PK', 'Kal Ho Naa Ho', 'Zindagi Na Milegi Dobara', 'Jab We Met', 'Chak De India',
    'Koi Mil Gaya', 'Taare Zameen Par', 'Munna Bhai MBBS', 'Baahubali', 'RRR', 'Dilwale Dulhania Le Jayenge', 'Hera Pheri',
    'Golmaal', 'Krrish', 'Titanic', 'Frozen', 'Jurassic Park', 'Spider-Man', 'Harry Potter', 'The Lion King', 'Finding Nemo',
  ].map((title) => ({ kind: 'movie' as const, title })),
  ...[
    'Kala Chashma', 'Chaiyya Chaiyya', 'Tum Hi Ho', 'Jai Ho', 'Naatu Naatu', 'Kesariya', 'Lungi Dance', 'Shape of You',
    'Despacito', 'Baby Shark', 'Let It Go', 'Gangnam Style', 'Chammak Challo', 'Tum Tum', 'Aankh Marey',
  ].map((title) => ({ kind: 'song' as const, title })),
];

// ---------------------------------------------------------------------------
// Would You Rather
// ---------------------------------------------------------------------------
export const WYR: [string, string][] = [
  ['Lose your phone for a week', 'Let your mom read all your chats'],
  ['Only eat Maggi for a month', 'Never eat Maggi again'],
  ['Be stuck in Delhi traffic for 5 hours', 'Stand in Rajiv Chowk metro at rush hour for 5 hours'],
  ['Have your search history read out at a family function', 'Have your camera roll shown on a big screen at college'],
  ['Always be 10 minutes late', 'Always be 2 hours early'],
  ['Give up chai forever', 'Give up sweets forever'],
  ['Have free Zomato for life', 'Have free flights for life'],
  ['Know when you’ll die', 'Know how you’ll die'],
  ['Live without music', 'Live without movies and shows'],
  ['Be famous but broke', 'Be rich but nobody knows you'],
  ['Go back to school for a year', 'Do a job you hate for a year'],
  ['Have a pause button for your life', 'Have a rewind button for your life'],
  ['Speak every language', 'Talk to animals'],
  ['Never use social media again', 'Never watch anything on a screen again'],
  ['Win ₹1 crore now', 'Get ₹1 lakh every month for life'],
  ['Only be able to whisper', 'Only be able to shout'],
  ['Go on a trip with your parents', 'Go on a trip with your ex'],
  ['Always know when someone is lying', 'Always get away with lying'],
  ['Be the funniest person in the room', 'Be the smartest person in the room'],
  ['Live in the mountains', 'Live by the beach'],
  ['Have unlimited data', 'Have unlimited battery'],
  ['Be invisible', 'Be able to fly'],
  ['Read minds', 'See 10 seconds into the future'],
  ['Sing everything you say', 'Dance every time you hear music'],
  ['Eat only street food', 'Eat only five-star food'],
  ['Relive your best day once a year', 'Live a brand new best day once'],
  ['Lose all your photos', 'Lose all your chats'],
  ['Be a famous cricketer', 'Be a famous Bollywood actor'],
  ['Only text in emojis', 'Only send voice notes'],
  ['Have your boss follow you on Instagram', 'Have your parents follow you on Instagram'],
  ['Be forever 18', 'Be forever 30 with everything you know now'],
  ['Only ever travel by metro', 'Only ever travel by auto'],
  ['Find true love', 'Find ₹10 crore'],
  ['Forget your password every day', 'Have everyone know your password'],
  ['Wake up at 5 am every day', 'Sleep at 4 am every day'],
  ['Be stuck in a lift with your crush', 'Be stuck in a lift with your strictest teacher'],
  ['Have a Bollywood song play every time you enter a room', 'Have a laugh track after everything you say'],
  ['Get every exam paper a day early', 'Get a free trip abroad every year'],
  ['Have your group chat made public', 'Have your Google Maps history made public'],
  ['Be able to skip any queue', 'Never hit a red light'],
];

// ---------------------------------------------------------------------------
// Mind Meld: prompts by category. Everyone answers one word and hopes to match.
// ---------------------------------------------------------------------------
export const MIND_MELD: Record<string, string[]> = {
  Everyday: [
    'Something you find in a kitchen', 'A colour', 'Something cold', 'Something round', 'A fruit', 'Something in your bag',
    'A reason to be late', 'Something with wheels', 'Something you do on Sunday', 'An animal at the zoo', 'Something yellow',
    'A breakfast food', 'A school subject', 'Something you plug in', 'Something in a bathroom', 'A pet',
  ],
  Food: [
    'A street food', 'A pizza topping', 'Something you dip', 'A mithai', 'A drink at a wedding', 'Something spicy',
    'A South Indian dish', 'A chai-time snack', 'A fast food chain', 'Something you eat at the movies', 'A Maggi add-on',
    'Something in a thali', 'An ice cream flavour', 'A chutney',
  ],
  Delhi: [
    'A Delhi market', 'A place for a date in Delhi', 'Something you see in Delhi traffic', 'A Delhi winter thing',
    'A Delhi monument', 'A Delhi University college', 'Something Delhiites say a lot', 'A weekend trip from Delhi',
    'A Delhi Metro line colour', 'A famous Delhi food',
  ],
  'Movies & music': [
    'A Shah Rukh Khan movie', 'A Bollywood actor', 'A road trip song', 'A Netflix show', 'A cricketer', 'A singer',
    'A superhero', 'A dance move', 'A cartoon from childhood', 'A movie villain',
  ],
  Random: [
    'Something you’d take to a desert island', 'A superpower', 'A word that rhymes with “cat”', 'A reason to cancel plans',
    'Something under a bed', 'A job you’d hate', 'Something loud', 'A game you played as a kid', 'Something shiny',
    'A gift for your mom', 'Something you say to a dog', 'Something that smells good',
  ],
};
export const MIND_MELD_CATEGORIES = Object.keys(MIND_MELD);

// ---------------------------------------------------------------------------
// Secret Majority: questions by category.
// ---------------------------------------------------------------------------
export type MajorityQuestion = { q: string; options: string[] };
export const MAJORITY: Record<string, MajorityQuestion[]> = {
  Food: [
    { q: 'The best late-night food?', options: ['Maggi', 'Momos', 'Pizza', 'Paratha'] },
    { q: 'The best chai partner?', options: ['Parle-G', 'Samosa', 'Rusk', 'Pakoda'] },
    { q: 'The best mithai?', options: ['Gulab jamun', 'Rasgulla', 'Jalebi', 'Kaju katli'] },
    { q: 'Where should the group eat tonight?', options: ['Dhaba', 'Fancy restaurant', 'Someone’s home', 'Food court'] },
    { q: 'The best pizza topping?', options: ['Paneer', 'Corn', 'Pepperoni', 'Pineapple'] },
    { q: 'If you could eat only one forever?', options: ['Biryani', 'Chole bhature', 'Butter chicken', 'Dosa'] },
    { q: 'The best Maggi?', options: ['Classic masala', 'With veggies', 'With cheese', 'Dry fried'] },
  ],
  Friends: [
    { q: 'The best group trip?', options: ['Goa', 'Manali', 'Rishikesh', 'Jaipur'] },
    { q: 'The best way to spend a Saturday?', options: ['Movie', 'House party', 'Sleep all day', 'Road trip'] },
    { q: 'The worst group chat habit?', options: ['Leaving on read', 'Long voice notes', 'Too many memes', 'Good-morning forwards'] },
    { q: 'The most annoying friend habit?', options: ['Always late', 'Cancels last minute', 'On the phone all the time', 'Never pays back'] },
    { q: 'The best birthday surprise?', options: ['Midnight cake', 'A trip', 'Handmade gift', 'Big party'] },
    { q: 'Who pays on a group outing?', options: ['Split equally', 'Pay for what you ate', 'Birthday person treats', 'Whoever loses a bet'] },
  ],
  Life: [
    { q: 'Morning person or night owl?', options: ['Morning', 'Night', 'Neither', 'Depends on the day'] },
    { q: 'The best superpower?', options: ['Flying', 'Invisibility', 'Reading minds', 'Teleporting'] },
    { q: 'Dream job?', options: ['Startup founder', 'Government job', 'Travel creator', 'Sportsperson'] },
    { q: 'Most important in a partner?', options: ['Humour', 'Looks', 'Kindness', 'Ambition'] },
    { q: 'The best way to relax?', options: ['Music', 'Sleep', 'Shows', 'Going out'] },
    { q: 'Where would you live?', options: ['Big city', 'Hills', 'Beach town', 'Abroad'] },
  ],
  Delhi: [
    { q: 'The best Delhi market?', options: ['Sarojini', 'Lajpat Nagar', 'Chandni Chowk', 'Janpath'] },
    { q: 'The best Delhi season?', options: ['Winter', 'Monsoon', 'Spring', 'Summer'] },
    { q: 'The best way around Delhi?', options: ['Metro', 'Auto', 'Cab', 'Own ride'] },
    { q: 'The best hangout spot?', options: ['Hauz Khas', 'Connaught Place', 'Cyber Hub', 'Khan Market'] },
    { q: 'The best Delhi food?', options: ['Chole bhature', 'Momos', 'Paranthe Wali Gali', 'Butter chicken'] },
    { q: 'The best weekend escape from Delhi?', options: ['Rishikesh', 'Jaipur', 'Agra', 'Kasauli'] },
  ],
  'What if': [
    { q: 'You get ₹1 crore. First thing you do?', options: ['Travel', 'Invest it', 'Buy a car', 'Treat the group'] },
    { q: 'Zombie apocalypse. Where do you hide?', options: ['Mall', 'Metro tunnel', 'Hills', 'Your own room'] },
    { q: 'You can live in any decade.', options: ['The 90s', 'The 2000s', 'Right now', 'The future'] },
    { q: 'One app on your phone, forever.', options: ['WhatsApp', 'Instagram', 'YouTube', 'Spotify'] },
    { q: 'You can master one skill overnight.', options: ['Cooking', 'Dancing', 'Coding', 'A new language'] },
  ],
};
export const MAJORITY_CATEGORIES = Object.keys(MAJORITY);

export const STORY_THEMES = ['Funny', 'Spooky', 'Romance', 'Mystery', 'Sci-fi', 'Bollywood drama', 'Fairy tale', 'Office chaos'];

// ---------------------------------------------------------------------------
// Picking content for a match. Seeded by the session code, so every phone agrees, and a session never
// repeats an item until it has used them all.
// ---------------------------------------------------------------------------
function nth<T>(list: T[], code: string, salt: string, match: number): T {
  const order = pickN(list, list.length, seeded(`${code}|${salt}`));
  // (match 0 is the lobby; it shows match 1's content rather than nothing)
  const i = Math.max(0, match - 1) % order.length;
  return order[i];
}

export const bluffFact = (code: string, match: number) => nth(BLUFF_FACTS, code, 'bluff', match);
export const wyrQuestion = (code: string, match: number) => nth(WYR, code, 'wyr', match);
export function mindMeldPrompt(code: string, match: number, category: string): string {
  const pool = category in MIND_MELD ? MIND_MELD[category] : Object.values(MIND_MELD).flat();
  return nth(pool, code, `mm|${category}`, match);
}
export function majorityQuestion(code: string, match: number, category: string): MajorityQuestion {
  const pool = category in MAJORITY ? MAJORITY[category] : Object.values(MAJORITY).flat();
  return nth(pool, code, `sm|${category}`, match);
}
/** Three words to choose from for Draw & Guess (different for each person and each match). */
export function drawChoices(code: string, match: number, memberId: string): string[] {
  return pickN(DRAW_WORDS, 3, seeded(`${code}|draw|${match}|${memberId}`));
}

// ---------------------------------------------------------------------------
// Fastest Finger: words the app hands the hint giver (things that are fun to give hints for).
// ---------------------------------------------------------------------------
export const FF_WORDS = [
  'Elephant', 'Umbrella', 'Biryani', 'Cricket', 'Metro', 'Diwali', 'Taj Mahal', 'Mango', 'Chai', 'Samosa',
  'Auto rickshaw', 'Wedding', 'Exam', 'Monsoon', 'Netflix', 'Selfie', 'Gym', 'Rainbow', 'Pizza', 'Doctor',
  'Passport', 'Birthday', 'Traffic jam', 'Guitar', 'Football', 'Toothbrush', 'Volcano', 'Penguin', 'Camel', 'Pressure cooker',
  'Ceiling fan', 'Library', 'Airport', 'Hospital', 'Lift', 'Swimming pool', 'Mirror', 'Pillow', 'Alarm clock', 'Headphones',
  'Laptop', 'Kite', 'Peacock', 'Lion', 'Ghost', 'Dinosaur', 'Rocket', 'Moon', 'Snow', 'Desert',
  'Beach', 'Mountain', 'Bollywood', 'Holi', 'Rakhi', 'Momos', 'Pani puri', 'Ice cream', 'Chocolate', 'Popcorn',
  'Teacher', 'Police', 'Chef', 'Pilot', 'Magician', 'Superhero', 'Pirate', 'Robot', 'Zombie', 'Mermaid',
  'Train', 'Aeroplane', 'Ship', 'Bicycle', 'Scooty', 'Helicopter', 'Bus stop', 'Petrol pump', 'ATM', 'Mall',
  'Cinema', 'Zoo', 'Circus', 'Temple', 'Market', 'Hostel', 'Canteen', 'Wifi', 'Charger', 'Password',
  'WhatsApp', 'Instagram', 'YouTube', 'Google', 'Emoji', 'Meme', 'Gold', 'Diamond', 'Clock', 'Calendar',
];

// ---------------------------------------------------------------------------
// Most Likely To (live): prompts about the group.
// ---------------------------------------------------------------------------
export const LIKELY_PROMPTS = [
  'Who is most likely to cancel plans at the last minute?',
  'Who is most likely to become famous?',
  'Who is most likely to reply after three days?',
  'Who is most likely to get lost in their own city?',
  'Who is most likely to eat the last momo without asking?',
  'Who is most likely to start a startup?',
  'Who is most likely to cry at a movie?',
  'Who is most likely to forget a birthday?',
  'Who is most likely to survive a zombie apocalypse?',
  'Who is most likely to fall asleep at a party?',
  'Who is most likely to argue with a delivery app?',
  'Who is most likely to plan the trip and then not come?',
  'Who is most likely to marry first?',
  'Who is most likely to become a crorepati?',
  'Who is most likely to go viral for something embarrassing?',
  'Who is most likely to say “5 minutes” and take an hour?',
  'Who is most likely to adopt five dogs?',
  'Who is most likely to move abroad and never come back?',
  'Who is most likely to win a reality show?',
  'Who is most likely to text their ex at 2 am?',
  'Who is most likely to finish a whole pizza alone?',
  'Who is most likely to become a politician?',
  'Who is most likely to cry while cutting onions and blame the onions?',
  'Who is most likely to laugh at the wrong moment?',
  'Who is most likely to fight with an auto driver over ₹10?',
  'Who is most likely to have 200 unread WhatsApp chats?',
  'Who is most likely to spend their whole salary in one day?',
  'Who is most likely to become a teacher?',
  'Who is most likely to forget their own password?',
  'Who is most likely to dance at every wedding, invited or not?',
  'Who is most likely to fall for a scam call?',
  'Who is most likely to get a tattoo they regret?',
  'Who is most likely to start a podcast nobody listens to?',
  'Who is most likely to sleep through an exam?',
  'Who is most likely to become a vlogger?',
  'Who is most likely to be late to their own wedding?',
  'Who is most likely to keep a secret forever?',
  'Who is most likely to spill a secret by accident?',
  'Who is most likely to lose their phone this month?',
  'Who is most likely to be the first to leave the party?',
  'Who is most likely to be the last to leave the party?',
  'Who is most likely to win at Ludo by cheating?',
  'Who is most likely to cook for everyone?',
  'Who is most likely to become a gym influencer?',
  'Who is most likely to get the group into trouble?',
];
export const likelyPrompt = (code: string, match: number) => nth(LIKELY_PROMPTS, code, 'likely', match);

// ---------------------------------------------------------------------------
// Never Have I Ever: statements by category (fun, a little embarrassing, never mean).
// ---------------------------------------------------------------------------
export const NEVER: Record<string, string[]> = {
  Mild: [
    'eaten food that fell on the floor',
    'pretended to know a song and mumbled the words',
    'laughed so hard that chai came out of my nose',
    'waved back at someone who was waving at someone else',
    'sent a voice note longer than 3 minutes',
    'fallen asleep in a movie theatre',
    'said “on my way” while still in bed',
    'cried at an advertisement',
    'forgotten someone’s name right after they told me',
    'binge-watched a whole season in one day',
    'talked to my pet like it’s a person',
    'clapped when the plane landed',
    'eaten Maggi for breakfast, lunch and dinner',
    'used my mom’s phone to stalk someone',
    'walked into a glass door',
    'Googled myself',
    'worn the same T-shirt three days in a row',
    'practised an argument in the shower',
    'pretended to be on a call to avoid someone',
    'eaten a whole packet of chips and hidden the evidence',
  ],
  'College & work': [
    'faked being sick to skip class or work',
    'slept through an important exam or meeting',
    'copied homework minutes before it was due',
    'joined an online class just to switch off the camera and sleep',
    'been caught using my phone by a teacher or boss',
    'pretended to work while watching YouTube',
    'cried in a college or office washroom',
    'sent a message about someone to that same person',
    'replied-all by mistake',
    'bunked a lecture to go to the movies',
    'had a crush on a teacher',
    'lied on my resume (just a little)',
    'eaten someone else’s tiffin without asking',
    'blamed the Wi-Fi for something that was my fault',
    'submitted an assignment at 11:59 pm',
    'given a presentation without preparing at all',
    'signed attendance for a friend',
    'fallen asleep in the metro and missed my stop',
    'cried over marks',
    'changed my answer at the last second and got it wrong',
  ],
  Spicy: [
    'stalked my ex on Instagram',
    'had a crush on a friend’s sibling',
    'texted my ex at 2 am',
    'been on a date I wanted to run away from',
    'liked an old photo by mistake while stalking',
    'made a fake account to check someone’s profile',
    'lied about my age',
    'ghosted someone',
    'had a crush on someone in this group',
    'read someone else’s chats without them knowing',
    'pretended to be single when I wasn’t',
    'kept a gift I promised to share',
    'said “I love you” first and regretted it',
    'cancelled plans to stay home and do nothing',
    'drafted a long text to my crush and never sent it',
    'checked who viewed my story more than five times',
    'pretended my phone died to end a call',
    'flirted my way out of trouble',
    'gone through a partner’s phone',
    'kept a screenshot of someone’s chat as “proof”',
  ],
};
export const NEVER_CATEGORIES = Object.keys(NEVER);
export function neverStatement(code: string, match: number, category: string): string {
  const pool = category in NEVER ? NEVER[category] : Object.values(NEVER).flat();
  return nth(pool, code, `never|${category}`, match);
}
