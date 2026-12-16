import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { resolveDatabaseUrl } from "../src/lib/database-url";
import { hashPassword } from "../src/lib/password";
import { seedAdminPassword } from "../src/lib/seed-guard";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: resolveDatabaseUrl(process.env, "node-pg") }),
});

// Ask Unsplash for sources sized for how they're shown. Next's image optimizer downloads
// the whole source before resizing it and gives up after 7 s (a 504, shown as a broken
// image); 2000px originals (~850 KB) loading together passed that on a cold cache.
const img = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=80`;
/** Square face crop for agent and testimonial portraits (~50 KB). */
const portrait = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&crop=faces&w=600&h=600&q=80`;

// Islamabad sample data. Agents, addresses, buildings and phone numbers are
// fictional; sectors, societies and coordinates are real. Prices are in paisa
// (PKR × 100): 1 Crore = 10,000,000 PKR, 1 Lakh = 100,000 PKR.
const CRORE = 10_000_000n * 100n;
const LAKH = 100_000n * 100n;

const agents = [
  {
    slug: "ayesha-malik",
    name: "Ayesha Malik",
    title: "Founder & Principal Broker",
    bio: "Fifteen years guiding families and investors to landmark homes across Islamabad's E and F sectors.",
    email: "ayesha@aurelia.example",
    phone: "+92 51 0000 0001",
    photoUrl: portrait("1573496359142-b8d87734a5a2"),
    position: 0,
  },
  {
    slug: "hamza-qureshi",
    name: "Hamza Qureshi",
    title: "Senior Luxury Advisor",
    bio: "Specialist in Margalla-facing villas and off-market penthouses on Jinnah Avenue.",
    email: "hamza@aurelia.example",
    phone: "+92 51 0000 0002",
    photoUrl: portrait("1560250097-0b93528c311a"),
    position: 1,
  },
  {
    slug: "sana-javed",
    name: "Sana Javed",
    title: "Rentals & Investment Lead",
    bio: "Turns numbers into strategy: rental yields, corporate leases and long-term growth in DHA and Bahria.",
    email: "sana@aurelia.example",
    phone: "+92 51 0000 0003",
    photoUrl: portrait("1580489944761-15a19d654956"),
    position: 2,
  },
];

type Seed = Omit<Prisma.PropertyCreateInput, "images" | "agent" | "enquiries"> & {
  agentSlug: string;
  photos: string[];
};

const properties: Seed[] = [
  {
    slug: "margalla-edge-villa-e7",
    title: "Margalla Edge Villa",
    tagline: "The hills at the end of the lawn",
    description:
      "A sculptural five-bedroom villa on a two-kanal corner plot at the foot of the Margalla Hills, wrapped in floor-to-ceiling glass, with a heated pool, a full basement and a rooftop terrace facing the ridge.",
    type: "VILLA",
    purpose: "SALE",
    featured: true,
    priceCents: 85n * CRORE,
    bedrooms: 5,
    bathrooms: 6,
    areaSqft: 9800,
    landMarla: 40,
    yearBuilt: 2023,
    parking: 4,
    amenities: ["Margalla views", "Heated pool", "Basement", "Rooftop terrace", "Home cinema", "Solar backup"],
    address: "Street 12, Sector E-7",
    city: "Islamabad",
    area: "E-7",
    latitude: 33.7318,
    longitude: 73.0452,
    agentSlug: "ayesha-malik",
    photos: ["1613490493576-7fde63acd811", "1600607687939-ce8a6c25118c", "1600566753190-17f0baa2a6c3", "1600210492486-724fe5c67fb0"],
  },
  {
    slug: "the-meridian-penthouse",
    title: "The Meridian Penthouse",
    tagline: "Above Jinnah Avenue, level with the hills",
    description:
      "A full-floor penthouse with views from the Margalla Hills to Rawal Lake, a double-height living room, private lift and a wraparound terrace with plunge pool.",
    type: "PENTHOUSE",
    purpose: "SALE",
    featured: true,
    priceCents: 12n * CRORE,
    bedrooms: 4,
    bathrooms: 5,
    areaSqft: 6200,
    yearBuilt: 2021,
    parking: 3,
    amenities: ["Private lift", "Plunge pool", "Concierge", "Gym", "Standby generator", "Valet"],
    address: "Meridian Tower, Floor 22, Jinnah Avenue",
    city: "Islamabad",
    area: "Blue Area",
    latitude: 33.7165,
    longitude: 73.0805,
    tourUrl: "/tours/hotel_room.jpg", // CC0 panorama by Poly Haven (sample, not this listing)
    agentSlug: "hamza-qureshi",
    photos: ["1600607687644-c7171b42498f", "1600566753086-00f18fb6b3ea", "1616594039964-ae9021a400a0", "1600573472550-8090b5e0745e"],
  },
  {
    slug: "casa-lumen-f6",
    title: "Casa Lumen",
    tagline: "Modernist calm on a quiet F-6 street",
    description:
      "Clean lines, warm timber and stone. Six bedrooms set around a central courtyard garden on a leafy one-kanal plot, a short walk from Kohsar Market.",
    type: "HOUSE",
    purpose: "SALE",
    featured: true,
    priceCents: 60n * CRORE,
    bedrooms: 6,
    bathrooms: 7,
    areaSqft: 7200,
    landMarla: 20,
    yearBuilt: 2022,
    parking: 4,
    amenities: ["Courtyard garden", "Pool", "Servant quarters", "Library", "Basement", "EV charging"],
    address: "Street 27, Sector F-6/3",
    city: "Islamabad",
    area: "F-6",
    latitude: 33.7262,
    longitude: 73.0738,
    agentSlug: "ayesha-malik",
    photos: ["1600596542815-ffad4c1539a9", "1600585154340-be6161a56a0c", "1600585154526-990dced4db0d", "1600566752355-35792bedcfea"],
  },
  {
    slug: "markaz-view-residence-f11",
    title: "Markaz View Residence",
    tagline: "City living with the hills in the window",
    description:
      "A three-bedroom corner apartment above F-11 Markaz, with an open kitchen, floor-to-ceiling sliding glass and a long balcony facing the Margallas.",
    type: "APARTMENT",
    purpose: "SALE",
    featured: false,
    priceCents: 45n * CRORE / 10n,
    bedrooms: 3,
    bathrooms: 3,
    areaSqft: 2400,
    yearBuilt: 2019,
    parking: 2,
    amenities: ["Margalla views", "Gym", "Concierge", "Standby generator", "Covered parking"],
    address: "Markaz View, Tower B, F-11 Markaz",
    city: "Islamabad",
    area: "F-11",
    latitude: 33.6836,
    longitude: 72.9889,
    agentSlug: "hamza-qureshi",
    photos: ["1512917774080-9991f1c4c750", "1560448204-e02f11c3d0e2", "1522708323590-d24dbb6b0267"],
  },
  {
    slug: "botanica-garden-villa",
    title: "Botanica Garden Villa",
    tagline: "A private forest on the edge of the city",
    description:
      "Four bedrooms embraced by mature gardens on a one-kanal plot, with a natural swimming pond and an outdoor kitchen pavilion for long summer evenings.",
    type: "VILLA",
    purpose: "RENT",
    featured: true,
    priceCents: 45n * LAKH / 10n, // per month
    bedrooms: 4,
    bathrooms: 5,
    areaSqft: 5600,
    landMarla: 20,
    yearBuilt: 2018,
    parking: 3,
    amenities: ["Mature garden", "Natural pond", "Outdoor kitchen", "Solar backup", "Pet friendly"],
    address: "Sector C, Bahria Enclave",
    city: "Islamabad",
    area: "Bahria Enclave",
    latitude: 33.7001,
    longitude: 73.2126,
    agentSlug: "sana-javed",
    photos: ["1580587771525-78b9dba3b914", "1602343168117-bb8ffe3e2e9f", "1600047509807-ba8f99d2cdde"],
  },
  {
    slug: "greens-loft",
    title: "Greens Loft",
    tagline: "Industrial soul, open views",
    description: "A double-height two-bedroom loft with exposed concrete, steel-framed windows and views across the farmhouses of Gulberg Greens.",
    type: "APARTMENT",
    purpose: "RENT",
    featured: false,
    priceCents: 15n * LAKH / 10n,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1650,
    yearBuilt: 2020,
    parking: 1,
    amenities: ["Open views", "Co-working lounge", "Gym", "Standby generator"],
    address: "Block C, Gulberg Greens",
    city: "Islamabad",
    area: "Gulberg Greens",
    latitude: 33.6046,
    longitude: 73.1578,
    agentSlug: "sana-javed",
    photos: ["1502672260266-1c1ef2d93688", "1586023492125-27b2c045efd7", "1560185007-cde436f6a4d0"],
  },
  {
    slug: "hillside-family-home-dha",
    title: "Hillside Family Home",
    tagline: "Room to grow, park on the doorstep",
    description: "A bright five-bedroom family home on a one-kanal plot backing onto a community park, with a large lawn, a play area and schools nearby.",
    type: "HOUSE",
    purpose: "SALE",
    featured: false,
    priceCents: 7n * CRORE,
    bedrooms: 5,
    bathrooms: 5,
    areaSqft: 5400,
    landMarla: 20,
    yearBuilt: 2021,
    parking: 2,
    amenities: ["Park backing", "Lawn", "Servant quarters", "Community mosque", "Schools nearby"],
    address: "Street 9, Sector F, DHA Phase 2",
    city: "Islamabad",
    area: "DHA Phase 2",
    latitude: 33.5338,
    longitude: 73.1544,
    tourUrl: "/tours/lebombo.jpg", // CC0 panorama by Poly Haven (sample, not this listing)
    agentSlug: "ayesha-malik",
    photos: ["1568605114967-8130f3a36994", "1570129477492-45c003edd2be", "1564013799919-ab600027ffc6"],
  },
  {
    slug: "atrium-commercial-suite",
    title: "Atrium Commercial Suite",
    tagline: "Grade-A office on Jinnah Avenue",
    description: "A fitted 8,000 sq ft office floor with glass meeting rooms, a reception atrium, full power backup and dedicated parking.",
    type: "COMMERCIAL",
    purpose: "RENT",
    featured: false,
    status: "UNDER_OFFER",
    priceCents: 12n * LAKH,
    bedrooms: 0,
    bathrooms: 4,
    areaSqft: 8000,
    yearBuilt: 2017,
    parking: 12,
    amenities: ["Fitted", "Reception", "Meeting rooms", "24/7 access", "Power backup"],
    address: "Atrium Plaza, Floor 7, Jinnah Avenue",
    city: "Islamabad",
    area: "Blue Area",
    latitude: 33.7033,
    longitude: 73.0493,
    agentSlug: "hamza-qureshi",
    photos: ["1497366216548-37526070297c", "1554995207-c18c203602cb"],
  },
];

const testimonials = [
  { author: "Zainab & Omar R.", role: "Bought in E-7", quote: "They found us a home that wasn't even on the market. The whole process felt effortless.", photoUrl: portrait("1494790108377-be9c29b29330") },
  { author: "Faisal K.", role: "Investor", quote: "Sharp, honest advice on yields. Three properties later, I wouldn't work with anyone else.", photoUrl: portrait("1507003211169-0a1dd7228f2d") },
  { author: "Mehreen S.", role: "Rented in Bahria Enclave", quote: "Viewing to keys in nine days. Genuinely the smoothest move we've ever made.", photoUrl: null },
];

const settings: Record<string, string> = {
  companyName: "Aurelia Estates",
  phone: "+92 51 0000 000",
  whatsapp: "+92510000000",
  email: "hello@aurelia.example",
  officeAddress: "Level 9, Jinnah Avenue, Blue Area, Islamabad",
};

async function main() {
  // Fail before touching any data if the admin password is unsafe for this environment
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@aurelia.local").trim().toLowerCase();
  const adminPassword = seedAdminPassword(process.env.NODE_ENV, process.env.SEED_ADMIN_PASSWORD, adminEmail);

  // Idempotent: wipe content tables, then insert fresh.
  await prisma.$transaction([
    prisma.enquiry.deleteMany(),
    prisma.propertyImage.deleteMany(),
    prisma.property.deleteMany(),
    prisma.agent.deleteMany(),
    prisma.testimonial.deleteMany(),
  ]);

  const agentIds = new Map<string, string>();
  for (const a of agents) {
    const created = await prisma.agent.create({ data: a });
    agentIds.set(a.slug, created.id);
  }

  for (const { agentSlug, photos, ...p } of properties) {
    await prisma.property.create({
      data: {
        ...p,
        published: true,
        publishedAt: new Date(),
        agent: { connect: { id: agentIds.get(agentSlug)! } },
        images: {
          create: photos.map((id, i) => ({ url: img(id), alt: `${p.title} — photo ${i + 1}`, position: i })),
        },
      },
    });
  }

  await prisma.testimonial.createMany({ data: testimonials.map((t, i) => ({ ...t, position: i })) });

  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }

  await prisma.adminUser.upsert({
    where: { email: adminEmail },
    update: {},
    create: { email: adminEmail, name: "Admin", passwordHash: await hashPassword(adminPassword) },
  });

  console.log(`Seeded ${agents.length} agents, ${properties.length} properties, ${testimonials.length} testimonials.`);
  console.log(`Admin login: ${adminEmail} (password from SEED_ADMIN_PASSWORD, default for local only)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
