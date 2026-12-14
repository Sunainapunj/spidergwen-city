// ★ EDIT THIS FILE to change everything the four buildings show. ★
//
// Rules used here:
//  * Only facts you have told me are filled in. Everything else is a placeholder marked `todo: true`
//    (it renders as a dashed "add content" box). Nothing is invented: no dates, employers, stats, emails.
//  * `status` tags follow your Antarctic project convention: DOCUMENTED / PROPOSED / SIMULATED.
//  * Images: put files in /public/ and set `images: [{ src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/qik/final.png`, alt: '...' }]`.

export const PROFILE = {
  name: 'SUNAINA',
  role: 'PRODUCT DESIGNER',
  role2: 'HUMAN–AI INTERACTION DESIGNER',
  welcome: 'Welcome to my world. Explore my work through the city.',
};

const TODO = (what) => ({ todo: true, text: `TODO: ${what}` });

// ---------------------------------------------------------------------------------------------
// WORK: professional experience
// ---------------------------------------------------------------------------------------------
const work = {
  id: 'work',
  title: 'WORK',
  subtitle: 'Professional experience',
  groups: [
    { heading: 'Internship', items: [
      { meta: 'Web Design Intern · Muskan Impex Private Limited · Jul 2025 – Aug 2026',
        text: 'I worked on responsive website layouts and interface design, with a focus on usability and keeping pages consistent with each other.',
        bullets: ['Responsive layouts for desktop and mobile', 'Interface design for website pages', 'Usability and consistency across pages'] },
    ] },
    { heading: 'Experience', items: [
      { meta: 'Teaching & Training · A.S. Institution · Jun 2022 – Jan 2025',
        text: 'I adapted my teaching to learners with different needs, which built the communication, mentoring and feedback skills I now bring to research and design critique.',
        bullets: ['Adapted instruction to different learner needs', 'Mentoring and one-to-one support', 'Giving clear, useful feedback'] },
      { meta: 'Freelance Accounting & Financial Documentation · Independent · Mar 2020 – present',
        text: 'I organise financial records and documentation for clients, work that depends on accuracy, confidentiality and attention to detail.',
        bullets: ['Organising financial records', 'Preparing documentation', 'Handling information confidentially'] },
    ] },
    { heading: 'Research experience', items: [
      { meta: 'Google Maps Accessibility Redesign', stat: { value: '20', label: 'user interviews' },
        text: 'I conducted 20 user interviews and an accessibility audit, then synthesised the findings into design opportunities, an improved icon system and a high-fidelity prototype.' },
      { meta: 'Food Delivery Research Study',
        text: 'I used UX research, journey mapping and usability evaluation to identify pain points and possible improvements in the food delivery experience.' },
    ] },
    { heading: 'Professional development', items: [
      { meta: 'Product Management Program · IIT Roorkee · 2025 – present', text: 'Ongoing programme in product management.' },
      { meta: 'Google UX / Prototyping Course · Coursera', text: 'Coursework in UX design and prototyping.' },
    ] },
  ],
};

// ---------------------------------------------------------------------------------------------
// PROJECTS: each has a case study with these seven tabs
// ---------------------------------------------------------------------------------------------
export const CASE_STUDY_TABS = [
  ['overview', 'Overview'],
  ['problem', 'Problem'],
  ['research', 'Research'],
  ['process', 'Design process'],
  ['wireframes', 'Wireframes'],
  ['finalInterface', 'Final interface'],
  ['outcomes', 'Outcomes'],
];

const projects = {
  id: 'projects',
  title: 'PROJECTS',
  subtitle: 'UI/UX · Product design · Human–AI interaction · Research · Game design',
  // Each project with an `href` opens its full case study (the original files, in public/case-studies/).
  // `summary`, `facts` and `tags` are taken from that case study; nothing here is invented.
  items: [
    {
      id: 'mtoto',
      group: 'research',
      title: 'Mtoto',
      tagline: 'An AI companion for first-time smartphone users',
      kind: 'Human–AI interaction · UX research',
      summary: 'A floating guide that stays over every app, speaks the user’s language and walks them through a task one step at a time. They do every tap themselves, so the skill stays with them.',
      facts: ['12 research papers reviewed', '25 interviews across 5 domains', '109 guides in 6 languages'],
      tags: ['UX research', 'Conversational UX', 'Android', 'FastAPI'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/mtoto.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/mtoto.png`, coverFit: 'contain', coverBg: 'linear-gradient(135deg,#efe8ff,#cdbcff)',
      stats: [{ value: '12', label: 'Papers read' }, { value: '25', label: 'Interviews' }, { value: '109', label: 'Guides' }, { value: '6', label: 'Languages', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/mtoto.png`, fit: 'contain', bg: ['#cbb8ff', '#7a5ad6'], alt: 'Mtoto, the purple guide character, waving' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/mtoto-2.png`, fit: 'contain', bg: ['#e9e1ff', '#a58bf0'], alt: 'Mtoto standing and listening' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/mtoto-3.png`, fit: 'contain', bg: ['#2d2150', '#6b54b8'], alt: 'Mtoto resting, waiting until it is needed' },
      ],
      caseStudy: {},
    },
    {
      id: 'map-icons',
      group: 'research',
      title: 'Culturally Adaptive Map Icons',
      tagline: 'Reimagining how traditional Indian food is discovered through maps',
      kind: 'Dissertation · UX research',
      summary: 'Can culturally meaningful map icons help people recognise and discover traditional regional restaurants faster? I researched, sketched icons for states and union territories, built a high-fidelity icon system and A/B-tested where the cultural cue should sit.',
      facts: ['32 survey participants', 'A/B test of two icon versions', 'Maps-style prototype'],
      tags: ['User research', 'Comparative analysis', 'Icon system', 'A/B testing'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/culturally-adaptive-map-icons.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/map-icons.webp`, coverFit: 'contain', coverBg: 'linear-gradient(135deg,#fff4e6,#ffd9b3)',
      stats: [{ value: '32', label: 'Participants' }, { value: '2', label: 'Versions tested' }, { value: '4', label: 'Hi-fi icons' }, { value: 'Dissertation', label: 'Project', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/map-2.webp`, fit: 'contain', bg: ['#ffcf9a', '#c8571f'], alt: 'High-fidelity Punjab restaurant icon: a map pin wearing a turban, with a fork and knife' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/map-1.webp`, fit: 'contain', bg: ['#ffffff', '#f1ece6'], alt: 'Sheet of low-fidelity icon sketches for Indian states and union territories' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/map-3.webp`, fit: 'contain', bg: ['#ffffff', '#ece7e0'], alt: 'Sketch of a restaurant pin with a chilli and a bowl of rice' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/map-4.webp`, fit: 'contain', bg: ['#e8f0ff', '#8fb0e8'], alt: 'Maps-style prototype listing a Punjabi dhaba with its cultural icon' },
      ],
      caseStudy: {},
    },
    {
      id: 'healthy-bites',
      group: 'product',
      title: 'Healthy Bites',
      tagline: 'An AI-powered, personalised healthy food app',
      kind: 'UX/UI · Product design',
      summary: 'Healthy eating is often a decision problem, not a motivation one. Healthy Bites gives people personalised meal guidance, shows the reasoning behind each suggestion and makes ingredients transparent, so choosing well feels easier.',
      facts: ['Mobile app designed in Figma', '4 personas, from patients to food providers'],
      tags: ['HealthTech', 'FoodTech', 'AI', 'Design system'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/healthy-bites.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/healthy-bites.webp`, coverFit: 'contain', coverBg: 'linear-gradient(135deg,#e7f6ea,#b9e4c3)',
      stats: [{ value: '4', label: 'Personas' }, { value: 'Mobile', label: 'Platform' }, { value: 'Figma', label: 'Tool' }, { value: 'AI', label: 'Diet guidance', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/hb-1.webp`, fit: 'cover', alt: 'Healthy Bites packaging: a green bag and cup on an orange tray' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/hb-2.webp`, fit: 'contain', bg: ['#e7f6ea', '#5fae74'], alt: 'Healthy Bites app screen' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/hb-3.webp`, fit: 'cover', alt: 'Overview of the Healthy Bites screen flow' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/hb-4.png`, fit: 'contain', bg: ['#ffffff', '#e9f5ec'], alt: 'Healthy Bites logo' },
      ],
      caseStudy: {},
    },
    {
      id: 'antarctic-digital-twin',
      group: 'product',
      title: 'Antarctic Digital Twin',
      tagline: 'Dakshanetra · Eyes on the South · SIH 26060',
      kind: 'UX/UI · Dashboard',
      summary: 'A connected digital framework for remotely managing India’s Antarctic research stations, Maitri and Bharati, bringing buildings, energy, supplies and environment into one view so operators can see how one problem affects the others.',
      facts: ['Smart India Hackathon, SIH 26060', 'Prototype with simulated telemetry, not live data'],
      tags: ['Dark UI', 'Dashboard', 'Decision support'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/antarctic-digital-twin.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/antarctic.jpg`, coverFit: 'cover', coverBg: '#05080f',
      stats: [{ value: '2', label: 'Stations' }, { value: '4', label: 'Domains' }, { value: 'Prototype', label: 'Stage' }, { value: 'SIH 26060', label: 'Problem', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/ant-1.jpg`, fit: 'cover', alt: 'Earth seen from space with Antarctica in view' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/ant-2.jpg`, fit: 'cover', alt: 'Dakshanetra dashboard for Bharati station' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/ant-3.jpg`, fit: 'cover', alt: 'Domain overview screen: infrastructure, energy, logistics and environment' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/ant-4.jpg`, fit: 'cover', alt: 'Asset screen for CHP Unit 02 with simulated telemetry charts' },
      ],
      caseStudy: {},
    },
    {
      id: 'qik',
      group: 'game',
      title: 'QIK',
      tagline: 'Small cards, big thinking',
      kind: 'Game design · Visual design',
      summary: 'A science card game for Classes 5–10 that turns revision into collecting, connecting and explaining. Players build a topic card by card, then have to give clues, never the answer, to prove they understand it.',
      facts: ['52 cards, 4 science topics', '2–4 players', 'Cards, rulebook and packaging'],
      tags: ['Game design', 'Education', 'Packaging'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/qik-card-game.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/qik.webp`, coverFit: 'contain', coverBg: 'linear-gradient(135deg,#0b1a4a,#1e3a8a)',
      stats: [{ value: '52', label: 'Cards' }, { value: '4', label: 'Topics' }, { value: '2–4', label: 'Players' }, { value: '5–10', label: 'Classes', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/qik.webp`, fit: 'contain', bg: ['#1e3a8a', '#0b1a4a'], alt: 'QIK box art: two children holding cards under the QIK logo' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}assets/qik/packaging.webp`, fit: 'contain', bg: ['#f3f5ff', '#c9d3f5'], alt: 'QIK box packaging dieline' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}assets/qik/elec-m.webp`, fit: 'contain', bg: ['#ff8a95', '#b8202f'], alt: 'Electricity & Current master card' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}assets/qik/light-m.webp`, fit: 'contain', bg: ['#8ab8ff', '#1f55c4'], alt: 'Light & Optics master card' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}assets/qik/rule-1.webp`, fit: 'contain', bg: ['#ffe07a', '#e0a400'], alt: 'First panel of the QIK rulebook' },
      ],
      caseStudy: {},
    },
    {
      id: 'twist-and-trail',
      group: 'game',
      title: 'Twist & Trail',
      tagline: 'Slow moves. Big adventures.',
      kind: 'Board game design',
      summary: 'A snail race along a single spiral shell. Every roll is a gamble: one cell holds a juicy strawberry, the next a hungry bird. The interactive case study lets you explore the board, meet the racers and play a round.',
      facts: ['70-cell spiral board', '2–4 snail racers', '14 special cells: 7 help, 7 hinder'],
      tags: ['Game design', 'Illustration', 'Packaging'],
      href: `${import.meta.env?.BASE_URL ?? "/"}case-studies/twist-and-trail.html`,
      cover: `${import.meta.env?.BASE_URL ?? "/"}case-studies/covers/twist-and-trail.webp`, coverFit: 'cover', coverBg: '#063d27',
      stats: [{ value: '70', label: 'Cells' }, { value: '2–4', label: 'Players' }, { value: '14', label: 'Special cells' }, { value: '4', label: 'Snail tokens', restOnly: true }],
      scenes: [
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/twist-1.webp`, fit: 'cover', alt: 'Twist & Trail box art: a snail in a forest beside the logo' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/twist-2.webp`, fit: 'cover', alt: 'The spiral board with the rules printed beside it' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/twist-3.webp`, fit: 'contain', bg: ['#2f7d4a', '#0d3b22'], alt: 'The 70-cell snail-shell spiral board' },
        { src: `${import.meta.env?.BASE_URL ?? "/"}case-studies/scenes/twist-4.webp`, fit: 'contain', bg: ['#2f7d4a', '#0d3b22'], alt: 'Back of the box with how to play and the game components' },
      ],
      caseStudy: {},
    },
  ],
  more: [],
};

// ---------------------------------------------------------------------------------------------
// ABOUT ME
// ---------------------------------------------------------------------------------------------
const about = {
  id: 'about',
  title: 'ABOUT ME',
  subtitle: `${PROFILE.role} · ${PROFILE.role2}`,
  groups: [
    { heading: 'Introduction', items: [{ ...TODO('a short introduction in your own words'), meta: '' }] },
    { heading: 'Education', items: [{ ...TODO('education'), meta: '' }] },
    { heading: 'Design philosophy', items: [{ ...TODO('your design philosophy'), meta: '' }] },
    { heading: 'Skills', items: [{ ...TODO('skills'), meta: '' }] },
    { heading: 'Design tools', items: [{ ...TODO('tools you use'), meta: '' }] },
    { heading: 'Research interests', items: [{ ...TODO('research interests'), meta: '' }] },
    { heading: 'Professional background', items: [{ ...TODO('professional background'), meta: '' }] },
  ],
};

// ---------------------------------------------------------------------------------------------
// ABOUT ME page (the full-screen About scene, src/ui/AboutScene.jsx). Every fact below is one you gave me;
// there are no invented numbers, ratings or results.
// ---------------------------------------------------------------------------------------------
export const ABOUT_PAGE = {
  name: 'Sunaina',
  headline: 'I design digital experiences that feel clear, accessible and easy to trust.',
  location: 'Amritsar, Punjab, India',
  now: 'M.Sc. UI/UX candidate · exploring human–AI interaction',
  intro: [
    'I’m Sunaina, a product designer who cares about making digital experiences clearer, more accessible and easier to use. I bring research, interaction design and prototyping together: I start by understanding what people need, then shape it into product ideas they can actually use.',
    'I’m currently pursuing an M.Sc. in UI/UX, and I’m especially drawn to human–AI interaction: designing technology that leaves people feeling capable and in control, rather than replaced.',
  ],
  philosophy: [
    { title: 'Listen first', text: 'I begin with people and their context, before I open a design file.' },
    { title: 'Define before solving', text: 'Research tells me what the real problem is, so I don’t fall in love with the first solution.' },
    { title: 'Clear, accessible, consistent', text: 'Interfaces should read easily, work for more people, and behave the same way everywhere.' },
    { title: 'Guide, don’t take over', text: 'In AI experiences I aim for useful guidance that keeps people in charge of their own choices.' },
  ],
  // the four steps of my process; `methods` are taken from my own skills list below
  process: [
    { name: 'Listen', text: 'I start with the people I’m designing for: what they’re trying to do, where it gets hard, and the context around it.', methods: ['User interviews', 'Surveys', 'Empathy mapping'] },
    { name: 'Find patterns', text: 'I sort what I heard into themes, so the real problem is clear before I sketch anything.', methods: ['Research synthesis', 'Personas', 'User journey mapping'] },
    { name: 'Prototype', text: 'I turn the strongest idea into something people can try, from rough flows to high-fidelity screens.', methods: ['User flows', 'Wireframing', 'Prototyping'] },
    { name: 'Evaluate', text: 'I test it with people and check it against usability and accessibility standards. What I learn feeds the next round of listening.', methods: ['Usability testing', 'Heuristic evaluation', 'Accessibility audits'] },
  ],
  skills: [
    { group: 'Product & experience design', items: ['Product design', 'UX design', 'Service design', 'User-centered design', 'Interaction design'] },
    { group: 'Research', items: ['User interviews', 'Surveys', 'Usability testing', 'Heuristic evaluation', 'Accessibility audits', 'User journey mapping', 'Personas', 'Empathy mapping', 'Research synthesis'] },
    { group: 'Design & delivery', items: ['Wireframing', 'Storyboarding', 'Information architecture', 'User flows', 'Prototyping', 'High-fidelity UI design', 'Responsive design', 'Design systems', 'Component libraries'] },
    { group: 'Ways of working', items: ['Analytical thinking', 'Problem solving', 'Prioritization', 'Attention to detail', 'Communication', 'Collaboration', 'Adaptability', 'Knowledge sharing'] },
  ],
  tools: [
    { id: 'figma', name: 'Figma', use: 'Interface design and interactive prototypes' },
    { id: 'figjam', name: 'FigJam', use: 'Workshops and collaboration' },
    { id: 'miro', name: 'Miro', use: 'Visual mapping and collaborative thinking' },
    { id: 'forms', name: 'Google Forms', use: 'Surveys and feedback collection' },
  ],
  artifacts: [
    { id: 'flow', name: 'User flows' }, { id: 'journey', name: 'Journey maps' }, { id: 'persona', name: 'Personas' },
    { id: 'wire', name: 'Wireframes' }, { id: 'proto', name: 'Interactive prototypes' },
  ],
  // dates as given; `to: null` = ongoing. Months are 1-12; year-only entries have no months.
  education: [
    { title: 'M.Sc. UI/UX', org: 'Lovely Professional University', from: [2025], to: [2027], when: '2025–2027', status: 'Pursuing', note: 'CGPA 9.5' },
    { title: 'B.Com', org: 'Manipal University Jaipur', from: [2023], to: [2026], when: '2023–2026', note: 'CGPA 8.6' },
    { title: 'B.Sc. Information Technology', org: 'Lovely Professional University', from: [2022], to: [2025], when: '2022–2025', note: 'CGPA 7.9' },
    { title: 'Diploma in Computer Applications', org: 'Guru Nanak Dev University', from: [2020], to: [2021], when: '2020–2021', note: 'CGPA 8.9' },
  ],
  experience: [
    { title: 'Web Design Intern', org: 'Muskan Impex Private Limited', from: [2025, 7], to: [2026, 8], when: 'Jul 2025 – Aug 2026',
      text: 'I worked on responsive website layouts and interface design, and learned how much small details of usability and consistency across pages matter.' },
    { title: 'Teaching & Training', org: 'A.S. Institution', from: [2022, 6], to: [2025, 1], when: 'Jun 2022 – Jan 2025',
      text: 'Adapting lessons to different learners taught me to explain clearly, mentor patiently and give useful feedback, which I now use in research and critique.' },
    { title: 'Freelance Accounting & Financial Documentation', org: 'Independent', from: [2020, 3], to: null, when: 'Mar 2020 – present',
      text: 'I organise financial records and documents, work that has made accuracy, confidentiality and attention to detail second nature.' },
  ],
  interests: ['Accessibility and inclusive design', 'Human–AI interaction', 'Older adults’ experiences with digital services', 'Consumer experiences such as food delivery'],
  languages: [
    { name: 'English', level: 'Professional' }, { name: 'Hindi', level: 'Fluent' }, { name: 'Punjabi', level: 'Native' },
  ],
  learning: [
    { title: 'Product Management Program', org: 'IIT Roorkee', when: '2025 – present' },
    { title: 'Google UX / Prototyping Course', org: 'Coursera', when: '' },
  ],
};

// ---------------------------------------------------------------------------------------------
// CONTACT: shown as the "Let's connect" scene (src/components/ui/closing-tiles-sphere.jsx)
// ---------------------------------------------------------------------------------------------
const contact = {
  id: 'contact',
  title: 'CONTACT',
  subtitle: "Let's connect",
  email: 'sunainapunj1318@gmail.com',
  phone: '9888117812',
  linkedin: { handle: 'in/sunaina1218', href: 'https://www.linkedin.com/in/sunaina1218' },
  links: [
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/sunaina1218' },
  ],
  note: 'Professional contact information',
};

export const SECTIONS = { work, projects, about, contact };
