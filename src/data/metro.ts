// The Delhi NCR metro network, built from each line's station list in order.
// Used to find the fairest place to meet. Travel times are estimates: about 2.2 minutes a stop,
// longer on the Airport Express, plus a few minutes for each change of line.

export type LineId =
  | 'red'
  | 'yellow'
  | 'blue'
  | 'blue2'
  | 'green'
  | 'green2'
  | 'violet'
  | 'pink'
  | 'pink2'
  | 'magenta'
  | 'grey'
  | 'airport'
  | 'aqua'
  | 'rapid';

export type Line = { id: LineId; name: string; color: string; minutesPerStop: number; segments: { stations: string[]; loop?: boolean }[] };

export const LINES: Line[] = [
  {
    id: 'red',
    name: 'Red Line',
    color: '#E5383B',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Shaheed Sthal (New Bus Adda)', 'Hindon River', 'Arthala', 'Mohan Nagar', 'Shyam Park', 'Major Mohit Sharma Rajendra Nagar',
          'Raj Bagh', 'Shaheed Nagar', 'Dilshad Garden', 'Jhilmil', 'Mansarovar Park', 'Shahdara', 'Welcome', 'Seelampur', 'Shastri Park',
          'Kashmere Gate', 'Tis Hazari', 'Pulbangash', 'Pratap Nagar', 'Shastri Nagar', 'Inderlok', 'Kanhaiya Nagar', 'Keshav Puram',
          'Netaji Subhash Place', 'Kohat Enclave', 'Madhuban Chowk', 'Rohini', 'Dr. Baba Saheb Ambedkar Hospital', 'Rithala',
        ],
      },
    ],
  },
  {
    id: 'yellow',
    name: 'Yellow Line',
    color: '#E6B800',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Samaypur Badli', 'Rohini Sector 18, 19', 'Haiderpur Badli Mor', 'Jahangirpuri', 'Adarsh Nagar', 'Azadpur', 'Model Town',
          'Guru Tegh Bahadur Nagar', 'Vishwavidyalaya', 'Vidhan Sabha', 'Civil Lines', 'Kashmere Gate', 'Chandni Chowk', 'Chawri Bazar',
          'New Delhi', 'Rajiv Chowk', 'Patel Chowk', 'Central Secretariat', 'Seva Teerth (Udyog Bhawan)', 'Lok Kalyan Marg', 'Jor Bagh',
          'Dilli Haat - INA', 'AIIMS', 'Green Park', 'Hauz Khas', 'Malviya Nagar', 'Saket', 'Qutab Minar', 'Chhatarpur', 'Sultanpur',
          'Ghitorni', 'Arjan Garh', 'Guru Dronacharya', 'Sikanderpur', 'MG Road', 'IFFCO Chowk', 'Millennium City Centre Gurugram',
        ],
      },
    ],
  },
  {
    id: 'blue',
    name: 'Blue Line',
    color: '#2F6FEB',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Noida Electronic City', 'Noida Sector 62', 'Noida Sector 59', 'Noida Sector 61', 'Noida Sector 52', 'Noida Sector 34',
          'Noida City Centre', 'Golf Course', 'Botanical Garden', 'Noida Sector 18', 'Noida Sector 16', 'Noida Sector 15', 'New Ashok Nagar',
          'Mayur Vihar Extension', 'Mayur Vihar-I', 'Akshardham', 'Yamuna Bank', 'Indraprastha', 'Supreme Court', 'Mandi House',
          'Barakhamba Road', 'Rajiv Chowk', 'Ramakrishna Ashram Marg', 'Jhandewalan', 'Karol Bagh', 'Rajendra Place', 'Patel Nagar',
          'Shadipur', 'Kirti Nagar', 'Moti Nagar', 'Ramesh Nagar', 'Rajouri Garden', 'Tagore Garden', 'Subhash Nagar', 'Tilak Nagar',
          'Janakpuri East', 'Janakpuri West', 'Uttam Nagar East', 'Uttam Nagar West', 'Nawada', 'Dwarka Mor', 'Dwarka-Kakrola', 'Dwarka Sector 14',
          'Dwarka Sector 13', 'Dwarka Sector 12', 'Dwarka Sector 11', 'Dwarka Sector 10', 'Dwarka Sector 9', 'Dwarka Sector 8',
          'Dwarka Sector 21',
        ],
      },
    ],
  },
  {
    id: 'blue2',
    name: 'Blue Line (Vaishali branch)',
    color: '#2F6FEB',
    minutesPerStop: 2.2,
    segments: [{ stations: ['Yamuna Bank', 'Laxmi Nagar', 'Nirman Vihar', 'Preet Vihar', 'Karkarduma', 'Anand Vihar', 'Kaushambi', 'Vaishali'] }],
  },
  {
    id: 'green',
    name: 'Green Line',
    color: '#2BA84A',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Inderlok', 'Ashok Park Main', 'Punjabi Bagh', 'Punjabi Bagh West', 'Shivaji Park', 'Madipur', 'Paschim Vihar East',
          'Paschim Vihar West', 'Peeragarhi', 'Udyog Nagar', 'Maharaja Surajmal Stadium', 'Nangloi', 'Nangloi Railway Station',
          'Rajdhani Park', 'Mundka', 'Mundka Industrial Area', 'Ghevra', 'Tikri Kalan', 'Tikri Border', 'Pandit Shree Ram Sharma',
          'Bahadurgarh City', 'Brigadier Hoshiyar Singh',
        ],
      },
    ],
  },
  {
    id: 'green2',
    name: 'Green Line (Kirti Nagar branch)',
    color: '#2BA84A',
    minutesPerStop: 2.2,
    segments: [{ stations: ['Kirti Nagar', 'Satguru Ram Singh Marg', 'Ashok Park Main'] }],
  },
  {
    id: 'violet',
    name: 'Violet Line',
    color: '#7A3FB8',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Kashmere Gate', 'Lal Qila', 'Jama Masjid', 'Delhi Gate', 'ITO', 'Mandi House', 'Janpath', 'Central Secretariat', 'Khan Market',
          'Jawaharlal Nehru Stadium', 'Jangpura', 'Lajpat Nagar', 'Moolchand', 'Kailash Colony', 'Nehru Place', 'Kalkaji Mandir',
          'Govindpuri', 'Harkesh Nagar Okhla', 'Jasola Apollo', 'Sarita Vihar', 'Mohan Estate', 'Tughlakabad Station', 'Badarpur Border',
          'Sarai', 'NHPC Chowk', 'Mewla Maharajpur', 'Sector 28', 'Badkal Mor', 'Old Faridabad', 'Neelam Chowk Ajronda', 'Bata Chowk',
          'Escorts Mujesar', 'Sant Surdas - Sihi', 'Raja Nahar Singh',
        ],
      },
    ],
  },
  {
    id: 'pink',
    name: 'Pink Line',
    color: '#FF5FA2',
    minutesPerStop: 2.2,
    segments: [
      {
        loop: true,
        stations: [
          'Maujpur - Babarpur', 'Yamuna Vihar', 'Bhajanpura', 'Khajuri Khas', 'Nanaksar - Sonia Vihar', 'Jagatpur - Wazirabad',
          'Jharoda Majra', 'Burari', 'Majlis Park', 'Azadpur', 'Shalimar Bagh', 'Netaji Subhash Place', 'Shakurpur', 'Punjabi Bagh West',
          'ESI - Basaidarapur', 'Rajouri Garden', 'Mayapuri', 'Naraina Vihar', 'Delhi Cantt.', 'Durgabai Deshmukh South Campus',
          'Sir M. Vishweshwaraiah Moti Bagh', 'Bhikaji Cama Place', 'Sarojini Nagar', 'Dilli Haat - INA', 'South Extension', 'Lajpat Nagar',
          'Vinobapuri', 'Ashram', 'Sarai Kale Khan - Nizamuddin', 'Mayur Vihar-I', 'Shree Ram Mandir Mayur Vihar', 'Trilokpuri - Sanjay Lake',
          'East Vinod Nagar - Mayur Vihar II', 'Mandawali - West Vinod Nagar', 'IP Extension', 'Anand Vihar', 'Karkarduma',
          'Karkarduma Court', 'Krishna Nagar', 'East Azad Nagar', 'Welcome', 'Jaffrabad',
        ],
      },
    ],
  },
  {
    id: 'pink2',
    name: 'Pink Line (Shiv Vihar branch)',
    color: '#FF5FA2',
    minutesPerStop: 2.2,
    segments: [{ stations: ['Maujpur - Babarpur', 'Gokulpuri', 'Johri Enclave', 'Shiv Vihar'] }],
  },
  {
    id: 'magenta',
    name: 'Magenta Line',
    color: '#C2185B',
    minutesPerStop: 2.2,
    segments: [
      {
        stations: [
          'Majlis Park', 'Bhalaswa', 'Haiderpur Badli Mor', 'Haiderpur Village', 'Uttari Pitampura - Prashant Vihar', 'Madhuban Chowk (Magenta)',
          'Deepali Chowk',
        ],
      },
      {
        stations: [
          'Krishna Park Extension', 'Janakpuri West', 'Dabri Mor - Janakpuri South', 'Dashrathpuri', 'Palam', 'Sadar Bazar Cantonment',
          'Terminal 1-IGI Airport', 'Shankar Vihar', 'Vasant Vihar', 'Munirka', 'R. K. Puram', 'IIT', 'Hauz Khas', 'Panchsheel Park',
          'Chirag Delhi', 'Greater Kailash', 'Nehru Enclave', 'Kalkaji Mandir', 'Okhla NSIC', 'Sukhdev Vihar', 'Jamia Millia Islamia',
          'Okhla Vihar', 'Jasola Vihar Shaheen Bagh', 'Kalindi Kunj', 'Okhla Bird Sanctuary', 'Botanical Garden',
        ],
      },
    ],
  },
  {
    id: 'grey',
    name: 'Grey Line',
    color: '#8A8A8A',
    minutesPerStop: 2.2,
    segments: [{ stations: ['Dwarka-Kakrola', 'Nangli', 'Najafgarh', 'Dhansa Bus Stand'] }],
  },
  {
    id: 'airport',
    name: 'Airport Express',
    color: '#FF8A3D',
    minutesPerStop: 5,
    segments: [
      { stations: ['New Delhi', 'Shivaji Stadium', 'Dhaula Kuan', 'Delhi Aerocity', 'IGI Airport', 'Dwarka Sector 21', 'Yashobhoomi Dwarka Sector 25'] },
    ],
  },
  {
    id: 'aqua',
    name: 'Aqua Line',
    color: '#22B8CF',
    minutesPerStop: 2.4,
    segments: [
      {
        stations: [
          'Noida Sector 51', 'Noida Sector 50', 'Noida Sector 76', 'Noida Sector 101', 'Noida Sector 81', 'NSEZ', 'Noida Sector 83',
          'Noida Sector 137', 'Noida Sector 142', 'Noida Sector 143', 'Noida Sector 144', 'Noida Sector 145', 'Noida Sector 146',
          'Noida Sector 147', 'Noida Sector 148', 'Knowledge Park II', 'Pari Chowk', 'Alpha 1', 'Delta 1', 'GNIDA Office', 'Depot Station',
        ],
      },
    ],
  },
  {
    id: 'rapid',
    name: 'Rapid Metro',
    color: '#3D5AFE',
    minutesPerStop: 2,
    segments: [
      { stations: ['Sikanderpur', 'DLF Phase 2'] },
      { loop: true, stations: ['DLF Phase 2', 'Belvedere Towers', 'Cyber City', 'Moulsari Avenue', 'DLF Phase 3'] },
      { stations: ['Sikanderpur', 'DLF Phase 1', 'Sector 42-43', 'Sector 53-54', 'Sector 54 Chowk', 'Sector 55-56'] },
    ],
  },
];

/** Short walks between stations with no inside link: [from, to, minutes]. */
export const WALKS: [string, string, number][] = [
  ['Dhaula Kuan', 'Durgabai Deshmukh South Campus', 10],
  ['Noida Sector 52', 'Noida Sector 51', 10],
  ['Madhuban Chowk', 'Madhuban Chowk (Magenta)', 12],
];

/** Minutes to change lines inside one station. */
export const CHANGE_MINUTES = 6;
