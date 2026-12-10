import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { AvailabilityStatus, RoleType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { buildDefaultFreelancerAvatarUrl, buildDefaultFreelancerCoverUrl } from '../lib/avatar.js';

const FEMININE_FIRST_NAMES = new Set([
  'Elena',
  'Priya',
  'Sofia',
  'Hannah',
  'Fatima',
  'Ananya',
  'Chloe',
  'Nadia',
  'Meera',
  'Yuki',
  'Claire',
  'Grace',
  'Isabella',
  'Zara',
]);

function getSeedAvatarUrl(item) {
  const firstName = item.fullName.split(' ')[0];
  const style = FEMININE_FIRST_NAMES.has(firstName) ? 'f' : 'm';
  return buildDefaultFreelancerAvatarUrl(item.githubUsername, style);
}

const FREELANCER_SEEDS = [
  {
    fullName: 'Aarav Mehta',
    email: 'aarav.mehta@verifylog-talent.dev',
    headline: 'Senior Full-Stack React, Next.js & Node.js Engineer',
    bio: '6+ years building high-conversion e-commerce storefronts and multi-tenant SaaS platforms with React, TypeScript, Node.js, and PostgreSQL. Delivered custom cart, checkout, and Stripe/Razorpay payment flows for 14 retail brands.',
    skills: ['React', 'TypeScript', 'Next.js', 'Node.js', 'PostgreSQL', 'Stripe', 'Tailwind CSS'],
    experienceYears: 6,
    hourlyRateMin: 40,
    hourlyRateMax: 60,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Bengaluru, India',
    githubUsername: 'aaravmehta-dev',
    portfolioUrl: 'https://aaravmehta.dev',
  },
  {
    fullName: 'Elena Rostova',
    email: 'elena.rostova@verifylog-talent.dev',
    headline: 'E-Commerce & Payment Systems Architect (React + Express)',
    bio: 'Specialized in direct-to-consumer online stores, inventory sync, variant catalogs, and global payment gateways including Stripe, UPI, and PayPal. Focused on clean REST APIs and reliable order-fulfillment dashboards.',
    skills: ['React', 'Node.js', 'Express', 'PostgreSQL', 'Prisma', 'Payment Integration', 'REST API Design'],
    experienceYears: 7,
    hourlyRateMin: 55,
    hourlyRateMax: 75,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Warsaw, Poland',
    githubUsername: 'erostova-eng',
    portfolioUrl: 'https://elenarostova.io',
  },
  {
    fullName: 'Marcus Vance',
    email: 'marcus.vance@verifylog-talent.dev',
    headline: 'Mobile & Cross-Platform Lead (React Native, iOS & Android)',
    bio: '8 years shipping consumer mobile apps and synchronized web-to-mobile marketplaces on iOS and Android. Experienced with offline-first catalogs, push notifications, biometric auth, and App Store / Play Store releases.',
    skills: ['React Native', 'TypeScript', 'iOS', 'Android', 'Node.js', 'Firebase', 'REST API Design'],
    experienceYears: 8,
    hourlyRateMin: 65,
    hourlyRateMax: 90,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Austin, TX, USA',
    githubUsername: 'mvance-mobile',
    portfolioUrl: 'https://marcusvance.app',
  },
  {
    fullName: 'Priya Nair',
    email: 'priya.nair@verifylog-talent.dev',
    headline: 'AI & LLM Application Engineer (Python, FastAPI, Gemini)',
    bio: '5 years building stateful AI assistants, RAG pipelines, and structured-output workflow engines using Python, FastAPI, Gemini, OpenAI, and PostgreSQL/pgvector. Strong focus on guardrails and deterministic validation.',
    skills: ['Python', 'FastAPI', 'LLM Integration', 'Gemini', 'OpenAI', 'PostgreSQL', 'Prompt Engineering'],
    experienceYears: 5,
    hourlyRateMin: 45,
    hourlyRateMax: 65,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Kochi, India',
    githubUsername: 'priyanair-ai',
    portfolioUrl: 'https://priyanair.ai',
  },
  {
    fullName: 'Lucas Lindqvist',
    email: 'lucas.lindqvist@verifylog-talent.dev',
    headline: 'Principal SaaS Backend & Database Engineer (Node.js / Postgres)',
    bio: '9 years designing scalable multi-tenant SaaS backends, role-based access control, audit trails, and billing systems. Deep expertise in PostgreSQL query tuning, Prisma, Redis, and Dockerized deployments.',
    skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Prisma', 'Docker', 'AWS', 'REST API Design'],
    experienceYears: 9,
    hourlyRateMin: 75,
    hourlyRateMax: 105,
    availabilityStatus: AvailabilityStatus.PARTIALLY_AVAILABLE,
    weeklyHours: 20,
    location: 'Stockholm, Sweden',
    githubUsername: 'llindqvist-sys',
    portfolioUrl: 'https://lindqvist.systems',
  },
  {
    fullName: 'Sofia Alvarez',
    email: 'sofia.alvarez@verifylog-talent.dev',
    headline: 'Product UI/UX Designer & Frontend Design Systems Developer',
    bio: '6 years crafting clean SaaS dashboards, marketplace booking flows, and responsive component libraries in Figma, React, and Tailwind CSS. Bridges high-craft visual design directly with production frontend code.',
    skills: ['UI/UX Design', 'Figma', 'React', 'Tailwind CSS', 'TypeScript', 'Design Systems'],
    experienceYears: 6,
    hourlyRateMin: 45,
    hourlyRateMax: 65,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Madrid, Spain',
    githubUsername: 'sofia-ux-code',
    portfolioUrl: 'https://sofiaalvarez.design',
  },
  {
    fullName: 'Rohan Kulkarni',
    email: 'rohan.kulkarni@verifylog-talent.dev',
    headline: 'Full-Stack MERN & PostgreSQL Marketplace Developer',
    bio: '4 years delivering two-sided marketplaces, booking engines, and vendor admin portals with UPI, Razorpay, and Stripe Connect escrow workflows. Comfortable owning end-to-end MVP builds from schema to deployment.',
    skills: ['React', 'Node.js', 'PostgreSQL', 'Razorpay', 'UPI', 'Stripe', 'Express'],
    experienceYears: 4,
    hourlyRateMin: 25,
    hourlyRateMax: 40,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Pune, India',
    githubUsername: 'rohankulkarni-fs',
    portfolioUrl: 'https://rohankulkarni.in',
  },
  {
    fullName: 'Hannah Brooks',
    email: 'hannah.brooks@verifylog-talent.dev',
    headline: 'Flutter Cross-Platform Mobile & Web App Specialist',
    bio: '5 years building smooth iOS, Android, and web apps from a single Flutter codebase with clean state management, push alerts, and payment SDKs. Ideal for startups launching web and mobile together.',
    skills: ['Flutter', 'Dart', 'iOS', 'Android', 'Firebase', 'REST API Design', 'Payment Integration'],
    experienceYears: 5,
    hourlyRateMin: 50,
    hourlyRateMax: 70,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 32,
    location: 'Toronto, Canada',
    githubUsername: 'hbrooks-flutter',
    portfolioUrl: 'https://hannahbrooks.dev',
  },
  {
    fullName: 'Daniel Kim',
    email: 'daniel.kim@verifylog-talent.dev',
    headline: 'Healthcare & Telemedicine Portal Full-Stack Engineer',
    bio: '7 years engineering patient intake portals, appointment scheduling, HIPAA-conscious audit logging, and clinician summary dashboards in React, Node.js, Python, and PostgreSQL.',
    skills: ['React', 'TypeScript', 'Node.js', 'Python', 'PostgreSQL', 'AWS', 'Security'],
    experienceYears: 7,
    hourlyRateMin: 70,
    hourlyRateMax: 95,
    availabilityStatus: AvailabilityStatus.PARTIALLY_AVAILABLE,
    weeklyHours: 20,
    location: 'Seattle, WA, USA',
    githubUsername: 'dkim-health',
    portfolioUrl: 'https://danielkim.io',
  },
  {
    fullName: 'Fatima Zahra',
    email: 'fatima.zahra@verifylog-talent.dev',
    headline: 'Frontend React & TypeScript Specialist for Analytics Dashboards',
    bio: '4 years building fast, accessible data visualization dashboards, multi-step onboarding wizards, and real-time client workspaces using React 19, TypeScript, Vite, and Tailwind CSS.',
    skills: ['React', 'TypeScript', 'Tailwind CSS', 'Vite', 'REST API Design', 'UI/UX Design'],
    experienceYears: 4,
    hourlyRateMin: 30,
    hourlyRateMax: 45,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Casablanca, Morocco',
    githubUsername: 'fzahra-ui',
    portfolioUrl: 'https://fatimazahra.dev',
  },
  {
    fullName: 'Liam OConnor',
    email: 'liam.oconnor@verifylog-talent.dev',
    headline: 'Cloud DevOps, CI/CD & Production Infrastructure Engineer',
    bio: '8 years automating AWS, GCP, Docker, Terraform, and GitHub Actions pipelines for growing SaaS and fintech teams. Keeps production databases, TLS, monitoring, and zero-downtime deploys rock solid.',
    skills: ['AWS', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'PostgreSQL', 'Linux'],
    experienceYears: 8,
    hourlyRateMin: 65,
    hourlyRateMax: 90,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 30,
    location: 'Dublin, Ireland',
    githubUsername: 'liamoc-cloud',
    portfolioUrl: 'https://liamoconnor.cloud',
  },
  {
    fullName: 'Ananya Sharma',
    email: 'ananya.sharma@verifylog-talent.dev',
    headline: 'Full-Stack TypeScript & AI Chatbot Integration Developer',
    bio: '3+ years building customer-facing web portals, automated WhatsApp/SMS/email alerts, and Gemini/OpenAI-powered intake workflows using Next.js, Node.js, Prisma, and PostgreSQL.',
    skills: ['TypeScript', 'Next.js', 'React', 'Node.js', 'Prisma', 'LLM Integration', 'PostgreSQL'],
    experienceYears: 3,
    hourlyRateMin: 22,
    hourlyRateMax: 35,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Noida, India',
    githubUsername: 'ananyasharma-ts',
    portfolioUrl: 'https://ananyasharma.dev',
  },
  {
    fullName: 'Mateo Silva',
    email: 'mateo.silva@verifylog-talent.dev',
    headline: 'Python Django & FastAPI Backend + Scraping/Automation Expert',
    bio: '6 years creating high-throughput Python APIs, background job queues, webhook processors, and automated reporting services backed by PostgreSQL and Redis.',
    skills: ['Python', 'FastAPI', 'Django', 'PostgreSQL', 'Redis', 'Docker', 'REST API Design'],
    experienceYears: 6,
    hourlyRateMin: 40,
    hourlyRateMax: 58,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Sao Paulo, Brazil',
    githubUsername: 'mateosilva-py',
    portfolioUrl: 'https://mateosilva.dev',
  },
  {
    fullName: 'Chloe Bennett',
    email: 'chloe.bennett@verifylog-talent.dev',
    headline: 'QA Automation, Playwright & End-to-End Testing Lead',
    bio: '5 years protecting SaaS and e-commerce launches with automated Playwright, Cypress, API contract tests, and load testing suites integrated into GitHub Actions.',
    skills: ['QA Automation', 'Playwright', 'Cypress', 'TypeScript', 'API Testing', 'CI/CD'],
    experienceYears: 5,
    hourlyRateMin: 38,
    hourlyRateMax: 55,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 30,
    location: 'London, UK',
    githubUsername: 'cbennett-qa',
    portfolioUrl: 'https://chloebennett.qa',
  },
  {
    fullName: 'Vikram Deshmukh',
    email: 'vikram.deshmukh@verifylog-talent.dev',
    headline: 'Enterprise ERP, Inventory & Internal Ops Web App Architect',
    bio: '10 years building warehouse inventory trackers, B2B order management systems, invoice generators, and role-based internal tools with React, Node.js, PostgreSQL, and PDF/CSV reporting.',
    skills: ['React', 'Node.js', 'PostgreSQL', 'TypeScript', 'SQL', 'Admin Dashboards', 'REST API Design'],
    experienceYears: 10,
    hourlyRateMin: 50,
    hourlyRateMax: 75,
    availabilityStatus: AvailabilityStatus.PARTIALLY_AVAILABLE,
    weeklyHours: 24,
    location: 'Mumbai, India',
    githubUsername: 'vdeshmukh-erp',
    portfolioUrl: 'https://vikramdeshmukh.com',
  },
  {
    fullName: 'Nadia Hassan',
    email: 'nadia.hassan@verifylog-talent.dev',
    headline: 'Marketplace & Escrow Fintech Engineer (Stripe Connect / Node)',
    bio: '6 years engineering two-sided creator and service marketplaces with milestone escrow payouts, KYC onboarding, dispute workflows, and clean React frontends.',
    skills: ['Node.js', 'React', 'Stripe', 'Escrow', 'PostgreSQL', 'TypeScript', 'Express'],
    experienceYears: 6,
    hourlyRateMin: 48,
    hourlyRateMax: 70,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 36,
    location: 'Cairo, Egypt',
    githubUsername: 'nadiahassan-fin',
    portfolioUrl: 'https://nadiahassan.io',
  },
  {
    fullName: 'Oliver Weber',
    email: 'oliver.weber@verifylog-talent.dev',
    headline: 'Native iOS (Swift) & Android (Kotlin) Mobile Engineer',
    bio: '7 years crafting native iOS and Android applications featuring real-time media playback, background uploads, offline sync, and Apple Pay / Google Pay checkout.',
    skills: ['iOS', 'Swift', 'Android', 'Kotlin', 'Mobile App Development', 'REST API Design'],
    experienceYears: 7,
    hourlyRateMin: 60,
    hourlyRateMax: 85,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Berlin, Germany',
    githubUsername: 'oweber-mobile',
    portfolioUrl: 'https://oliverweber.app',
  },
  {
    fullName: 'Meera Iyer',
    email: 'meera.iyer@verifylog-talent.dev',
    headline: 'Data Engineer & BI Analytics Pipeline Developer (SQL / Python)',
    bio: '5 years turning raw application event logs into clean PostgreSQL/BigQuery warehouses, cohort retention metrics, and interactive executive KPI dashboards.',
    skills: ['Python', 'PostgreSQL', 'SQL', 'Data Pipelines', 'Analytics', 'FastAPI'],
    experienceYears: 5,
    hourlyRateMin: 35,
    hourlyRateMax: 52,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Chennai, India',
    githubUsername: 'meeraiyer-data',
    portfolioUrl: 'https://meeraiyer.data',
  },
  {
    fullName: 'Ethan Carter',
    email: 'ethan.carter@verifylog-talent.dev',
    headline: 'SaaS MVP Rapid Builder (Next.js, Supabase, Stripe, Tailwind)',
    bio: '4 years helping early-stage founders go from validated brief to launched SaaS MVP in 4 to 6 weeks using Next.js, TypeScript, Tailwind CSS, Prisma, and Stripe subscriptions.',
    skills: ['Next.js', 'React', 'TypeScript', 'Tailwind CSS', 'Prisma', 'Stripe', 'PostgreSQL'],
    experienceYears: 4,
    hourlyRateMin: 50,
    hourlyRateMax: 70,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Denver, CO, USA',
    githubUsername: 'ethancarter-mvp',
    portfolioUrl: 'https://ethancarter.build',
  },
  {
    fullName: 'Yuki Tanaka',
    email: 'yuki.tanaka@verifylog-talent.dev',
    headline: 'Realtime Collaboration & WebSocket Systems Engineer',
    bio: '6 years building live chat, collaborative whiteboards, video-review timelines, and low-latency WebSocket backends in Node.js, TypeScript, Redis, and React.',
    skills: ['Node.js', 'TypeScript', 'React', 'WebSockets', 'Redis', 'PostgreSQL'],
    experienceYears: 6,
    hourlyRateMin: 60,
    hourlyRateMax: 82,
    availabilityStatus: AvailabilityStatus.PARTIALLY_AVAILABLE,
    weeklyHours: 18,
    location: 'Tokyo, Japan',
    githubUsername: 'ytanaka-rt',
    portfolioUrl: 'https://yukitanaka.dev',
  },
  {
    fullName: 'Siddharth Verma',
    email: 'siddharth.verma@verifylog-talent.dev',
    headline: 'Junior-Mid Full-Stack Web Developer (React, Express, Postgres)',
    bio: '2.5 years building responsive business websites, contact portals, e-commerce catalogs, and REST APIs with React, Tailwind CSS, Express, and PostgreSQL. Fast communicator and detail-oriented.',
    skills: ['React', 'JavaScript', 'Node.js', 'Express', 'PostgreSQL', 'Tailwind CSS'],
    experienceYears: 3,
    hourlyRateMin: 18,
    hourlyRateMax: 28,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Jaipur, India',
    githubUsername: 'sidverma-web',
    portfolioUrl: 'https://siddharthverma.dev',
  },
  {
    fullName: 'Claire Moreau',
    email: 'claire.moreau@verifylog-talent.dev',
    headline: 'Digital Product Designer & Interactive Prototype Specialist',
    bio: '7 years designing B2B SaaS platforms, onboarding flows, and mobile shopping experiences in Figma with WCAG accessibility and developer-ready handoff specs.',
    skills: ['UI/UX Design', 'Figma', 'Prototyping', 'User Research', 'Design Systems', 'Tailwind CSS'],
    experienceYears: 7,
    hourlyRateMin: 52,
    hourlyRateMax: 72,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 30,
    location: 'Lyon, France',
    githubUsername: 'cmoreau-design',
    portfolioUrl: 'https://clairemoreau.studio',
  },
  {
    fullName: 'Tariq Al-Mansoor',
    email: 'tariq.almansoor@verifylog-talent.dev',
    headline: 'Application Security & Auth/Compliance Backend Engineer',
    bio: '8 years hardening Node.js and Python APIs, implementing OAuth2/JWT, immutable audit logging, rate limiting, and OWASP security reviews for fintech and SaaS products.',
    skills: ['Security', 'Node.js', 'Python', 'PostgreSQL', 'JWT', 'OAuth2', 'AWS'],
    experienceYears: 8,
    hourlyRateMin: 70,
    hourlyRateMax: 95,
    availabilityStatus: AvailabilityStatus.PARTIALLY_AVAILABLE,
    weeklyHours: 16,
    location: 'Dubai, UAE',
    githubUsername: 'tariqsec',
    portfolioUrl: 'https://tariqsec.io',
  },
  {
    fullName: 'Grace Okafor',
    email: 'grace.okafor@verifylog-talent.dev',
    headline: 'Cross-Platform Mobile & E-Commerce Checkout Developer',
    bio: '4 years shipping retail and service-booking apps using React Native, Expo, Node.js, and Stripe/Paystack integrations with smooth order-tracking screens.',
    skills: ['React Native', 'Expo', 'React', 'Node.js', 'Payment Integration', 'TypeScript'],
    experienceYears: 4,
    hourlyRateMin: 28,
    hourlyRateMax: 42,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 38,
    location: 'Lagos, Nigeria',
    githubUsername: 'graceokafor-rn',
    portfolioUrl: 'https://graceokafor.dev',
  },
  {
    fullName: 'Noah Patel',
    email: 'noah.patel@verifylog-talent.dev',
    headline: 'Headless E-Commerce & Storefront Performance Engineer',
    bio: '5 years optimizing product search, SEO, cart recovery, and inventory webhooks for online fashion and D2C brands using Next.js, TypeScript, and PostgreSQL.',
    skills: ['Next.js', 'React', 'TypeScript', 'E-Commerce', 'PostgreSQL', 'Stripe', 'SEO'],
    experienceYears: 5,
    hourlyRateMin: 42,
    hourlyRateMax: 60,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 35,
    location: 'Manchester, UK',
    githubUsername: 'noahpatel-ecom',
    portfolioUrl: 'https://noahpatel.co.uk',
  },
  {
    fullName: 'Isabella Rossi',
    email: 'isabella.rossi@verifylog-talent.dev',
    headline: 'Media & Creator Platform Full-Stack Engineer (Video + Web)',
    bio: '6 years building creator-editor collaboration platforms, S3/Cloudflare R2 chunked video uploads, timestamped review comments, and milestone payout flows.',
    skills: ['React', 'TypeScript', 'Node.js', 'AWS', 'PostgreSQL', 'Media Streaming', 'Stripe'],
    experienceYears: 6,
    hourlyRateMin: 50,
    hourlyRateMax: 68,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 32,
    location: 'Milan, Italy',
    githubUsername: 'irossi-media',
    portfolioUrl: 'https://isabellarossi.dev',
  },
  {
    fullName: 'Kabir Malhotra',
    email: 'kabir.malhotra@verifylog-talent.dev',
    headline: 'AI Agents, LangGraph & Document Automation Engineer',
    bio: '4 years developing multi-step AI triage assistants, PDF/invoice parsers, and structured brief generators with Python, FastAPI, Gemini, OpenAI, and Node.js.',
    skills: ['Python', 'FastAPI', 'LLM Integration', 'Gemini', 'OpenAI', 'Node.js', 'PostgreSQL'],
    experienceYears: 4,
    hourlyRateMin: 35,
    hourlyRateMax: 50,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Hyderabad, India',
    githubUsername: 'kabirm-agents',
    portfolioUrl: 'https://kabirmalhotra.ai',
  },
  {
    fullName: 'David Chen',
    email: 'david.chen@verifylog-talent.dev',
    headline: 'Staff Full-Stack Engineer (React, Go, Node.js, PostgreSQL)',
    bio: '9 years leading high-reliability web platforms, payment ledgers, and distributed microservices. Available for advisory architecture or hands-on sprint delivery.',
    skills: ['React', 'TypeScript', 'Node.js', 'Go', 'PostgreSQL', 'Docker', 'AWS'],
    experienceYears: 9,
    hourlyRateMin: 85,
    hourlyRateMax: 120,
    availabilityStatus: AvailabilityStatus.UNAVAILABLE,
    weeklyHours: 5,
    location: 'Vancouver, Canada',
    githubUsername: 'dchen-staff',
    portfolioUrl: 'https://davidchen.eng',
  },
  {
    fullName: 'Zara Khan',
    email: 'zara.khan@verifylog-talent.dev',
    headline: 'Booking & Service Marketplace Full-Stack Developer',
    bio: '4 years building tutor, clinic, and local service booking portals with calendar availability sync, SMS/email reminders, and secure card/UPI payments.',
    skills: ['React', 'Node.js', 'PostgreSQL', 'Calendar Integration', 'Payment Integration', 'Tailwind CSS'],
    experienceYears: 4,
    hourlyRateMin: 26,
    hourlyRateMax: 38,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    weeklyHours: 40,
    location: 'Lahore, Pakistan',
    githubUsername: 'zarakhan-fs',
    portfolioUrl: 'https://zarakhan.dev',
  },
  {
    fullName: 'Henrik Solberg',
    email: 'henrik.solberg@verifylog-talent.dev',
    headline: 'PostgreSQL, Prisma & High-Throughput API Specialist',
    bio: '7 years designing clean relational schemas, migrations, audit-logged APIs, and automated integration test suites for B2B SaaS products.',
    skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Prisma', 'REST API Design', 'Docker'],
    experienceYears: 7,
    hourlyRateMin: 58,
    hourlyRateMax: 78,
    availabilityStatus: AvailabilityStatus.UNAVAILABLE,
    weeklyHours: 0,
    location: 'Oslo, Norway',
    githubUsername: 'hsolberg-db',
    portfolioUrl: 'https://henriksolberg.no',
  },
];

async function ensureFreelancerMediaColumns() {
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "FreelancerProfile" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "FreelancerProfile" ADD COLUMN IF NOT EXISTS "backgroundImageUrl" TEXT;',
  );
}

export async function seedFreelancers({ disconnect = true } = {}) {
  await prisma.$connect();
  await ensureFreelancerMediaColumns();
  const passwordHash = await bcrypt.hash('VerifyLogTalent123!', 10);

  let createdCount = 0;
  let updatedCount = 0;

  try {
    for (const item of FREELANCER_SEEDS) {
      const existingUser = await prisma.user.findUnique({
        where: { email: item.email },
        select: { id: true },
      });

      const user = await prisma.user.upsert({
        where: { email: item.email },
        create: {
          email: item.email,
          passwordHash,
          fullName: item.fullName,
          primaryRole: RoleType.FREELANCER,
          isActive: true,
        },
        update: {
          fullName: item.fullName,
          primaryRole: RoleType.FREELANCER,
          isActive: true,
        },
      });

      await prisma.userRole.upsert({
        where: {
          userId_role: {
            userId: user.id,
            role: RoleType.FREELANCER,
          },
        },
        create: {
          userId: user.id,
          role: RoleType.FREELANCER,
        },
        update: {},
      });

      const githubUrl = `https://github.com/${item.githubUsername}`;
      const avatarUrl = getSeedAvatarUrl(item);
      const backgroundImageUrl = buildDefaultFreelancerCoverUrl(item.githubUsername);

      await prisma.freelancerProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          headline: item.headline,
          bio: item.bio,
          skills: item.skills,
          experienceYears: item.experienceYears,
          hourlyRateMin: item.hourlyRateMin,
          hourlyRateMax: item.hourlyRateMax,
          currency: 'USD',
          availabilityStatus: item.availabilityStatus,
          weeklyHours: item.weeklyHours,
          portfolioUrl: item.portfolioUrl,
          githubUsername: item.githubUsername,
          githubUrl,
          avatarUrl,
          backgroundImageUrl,
          location: item.location,
          isCompleted: true,
        },
        update: {
          headline: item.headline,
          bio: item.bio,
          skills: item.skills,
          experienceYears: item.experienceYears,
          hourlyRateMin: item.hourlyRateMin,
          hourlyRateMax: item.hourlyRateMax,
          currency: 'USD',
          availabilityStatus: item.availabilityStatus,
          weeklyHours: item.weeklyHours,
          portfolioUrl: item.portfolioUrl,
          githubUsername: item.githubUsername,
          githubUrl,
          avatarUrl,
          backgroundImageUrl,
          location: item.location,
          isCompleted: true,
        },
      });

      if (existingUser) {
        updatedCount += 1;
      } else {
        createdCount += 1;
      }
    }

    const totalCompletedFreelancers = await prisma.freelancerProfile.count({
      where: { isCompleted: true },
    });

    console.log(
      `Seeded ${FREELANCER_SEEDS.length} structured freelancer profiles (created: ${createdCount}, updated: ${updatedCount}). Total completed freelancers in DB: ${totalCompletedFreelancers}.`,
    );
  } finally {
    if (disconnect) {
      await prisma.$disconnect();
    }
  }
}

export async function ensureFreelancersSeeded() {
  await ensureFreelancerMediaColumns();
  const seedEmails = FREELANCER_SEEDS.map((item) => item.email);
  const existingSeededCount = await prisma.freelancerProfile.count({
    where: {
      isCompleted: true,
      avatarUrl: { not: null },
      backgroundImageUrl: { not: null },
      user: {
        email: { in: seedEmails },
        isActive: true,
      },
    },
  });
  if (existingSeededCount < FREELANCER_SEEDS.length) {
    await seedFreelancers({ disconnect: false });
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  seedFreelancers({ disconnect: true }).catch((err) => {
    console.error('Failed to seed freelancers:', err);
    process.exit(1);
  });
}
