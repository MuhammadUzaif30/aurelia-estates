import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const img = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=2000&q=80`;

const agents = [
  {
    slug: "sofia-marlowe",
    name: "Sofia Marlowe",
    title: "Founder & Principal Broker",
    bio: "Fifteen years guiding families and investors to landmark homes across the coast.",
    email: "sofia@aurelia.example",
    phone: "+1 555 0101",
    photoUrl: img("1573496359142-b8d87734a5a2"),
    position: 0,
  },
  {
    slug: "daniel-reyes",
    name: "Daniel Reyes",
    title: "Senior Luxury Advisor",
    bio: "Specialist in waterfront villas and off-market penthouses.",
    email: "daniel@aurelia.example",
    phone: "+1 555 0102",
    photoUrl: img("1560250097-0b93528c311a"),
    position: 1,
  },
  {
    slug: "amara-okafor",
    name: "Amara Okafor",
    title: "Rentals & Investment Lead",
    bio: "Turns numbers into strategy — yields, leases and long-term portfolio growth.",
    email: "amara@aurelia.example",
    phone: "+1 555 0103",
    photoUrl: img("1580489944761-15a19d654956"),
    position: 2,
  },
];

type Seed = Omit<Prisma.PropertyCreateInput, "images" | "agent" | "enquiries"> & {
  agentSlug: string;
  photos: string[];
};

const properties: Seed[] = [
  {
    slug: "villa-solace-palm-crest",
    title: "Villa Solace",
    tagline: "Glass, light and an endless horizon",
    description:
      "A sculptural five-bedroom villa wrapped in floor-to-ceiling glass, with a cantilevered infinity pool, private beach access and a rooftop terrace made for sunsets.",
    type: "VILLA",
    purpose: "SALE",
    featured: true,
    priceCents: 1_250_000_000n,
    bedrooms: 5,
    bathrooms: 6,
    areaSqft: 7800,
    yearBuilt: 2023,
    parking: 4,
    amenities: ["Infinity pool", "Private beach", "Smart home", "Rooftop terrace", "Home cinema", "Wine cellar"],
    address: "14 Frond K, Palm Crest",
    city: "Dubai",
    area: "Palm Jumeirah",
    latitude: 25.1124,
    longitude: 55.139,
    agentSlug: "sofia-marlowe",
    photos: ["1613490493576-7fde63acd811", "1600607687939-ce8a6c25118c", "1600566753190-17f0baa2a6c3", "1600210492486-724fe5c67fb0"],
  },
  {
    slug: "the-meridian-penthouse",
    title: "The Meridian Penthouse",
    tagline: "Sixty floors above the skyline",
    description:
      "A full-floor penthouse with 360° city and sea views, double-height living room, private elevator and a wraparound terrace with plunge pool.",
    type: "PENTHOUSE",
    purpose: "SALE",
    featured: true,
    priceCents: 890_000_000n,
    bedrooms: 4,
    bathrooms: 5,
    areaSqft: 6200,
    yearBuilt: 2021,
    parking: 3,
    amenities: ["Private elevator", "Plunge pool", "Concierge", "Gym", "Spa", "Valet"],
    address: "Meridian Tower, Floor 60",
    city: "Dubai",
    area: "Downtown",
    latitude: 25.1972,
    longitude: 55.2744,
    tourUrl: "/tours/hotel_room.jpg", // CC0 panorama by Poly Haven (sample, not this listing)
    agentSlug: "daniel-reyes",
    photos: ["1600607687644-c7171b42498f", "1600566753086-00f18fb6b3ea", "1616594039964-ae9021a400a0", "1600573472550-8090b5e0745e"],
  },
  {
    slug: "casa-lumen-emirates-hills",
    title: "Casa Lumen",
    tagline: "Modernist calm on the golf course",
    description:
      "Clean lines, warm timber and stone. Six bedrooms set around a central courtyard garden overlooking the 9th fairway.",
    type: "HOUSE",
    purpose: "SALE",
    featured: true,
    priceCents: 1_540_000_000n,
    bedrooms: 6,
    bathrooms: 7,
    areaSqft: 11200,
    yearBuilt: 2022,
    parking: 6,
    amenities: ["Golf views", "Courtyard garden", "Pool", "Staff quarters", "Library", "EV charging"],
    address: "Sector E, Emirates Hills",
    city: "Dubai",
    area: "Emirates Hills",
    latitude: 25.0689,
    longitude: 55.1647,
    agentSlug: "sofia-marlowe",
    photos: ["1600596542815-ffad4c1539a9", "1600585154340-be6161a56a0c", "1600585154526-990dced4db0d", "1600566752355-35792bedcfea"],
  },
  {
    slug: "marina-edge-residence",
    title: "Marina Edge Residence",
    tagline: "Waterfront living, yacht at your door",
    description:
      "A three-bedroom residence directly on the marina promenade, with a private berth, open kitchen and floor-to-ceiling sliding glass.",
    type: "APARTMENT",
    purpose: "SALE",
    featured: false,
    priceCents: 285_000_000n,
    bedrooms: 3,
    bathrooms: 3,
    areaSqft: 2400,
    yearBuilt: 2019,
    parking: 2,
    amenities: ["Marina views", "Private berth", "Pool", "Gym", "Concierge"],
    address: "Marina Promenade, Tower 3",
    city: "Dubai",
    area: "Dubai Marina",
    latitude: 25.0805,
    longitude: 55.1403,
    agentSlug: "daniel-reyes",
    photos: ["1512917774080-9991f1c4c750", "1560448204-e02f11c3d0e2", "1522708323590-d24dbb6b0267"],
  },
  {
    slug: "botanica-garden-villa",
    title: "Botanica Garden Villa",
    tagline: "A private forest in the city",
    description:
      "Four bedrooms embraced by mature tropical gardens, natural swimming pond and an outdoor kitchen pavilion.",
    type: "VILLA",
    purpose: "RENT",
    featured: true,
    priceCents: 4_500_000n, // per month
    bedrooms: 4,
    bathrooms: 5,
    areaSqft: 6900,
    yearBuilt: 2018,
    parking: 3,
    amenities: ["Tropical garden", "Natural pond", "Outdoor kitchen", "Yoga deck", "Pet friendly"],
    address: "The Nest, Al Barari",
    city: "Dubai",
    area: "Al Barari",
    latitude: 25.0989,
    longitude: 55.3155,
    agentSlug: "amara-okafor",
    photos: ["1580587771525-78b9dba3b914", "1602343168117-bb8ffe3e2e9f", "1600047509807-ba8f99d2cdde"],
  },
  {
    slug: "canal-view-loft",
    title: "Canal View Loft",
    tagline: "Industrial soul, skyline views",
    description: "A double-height two-bedroom loft with exposed concrete, steel-framed windows and canal views.",
    type: "APARTMENT",
    purpose: "RENT",
    featured: false,
    priceCents: 1_200_000n,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1650,
    yearBuilt: 2020,
    parking: 1,
    amenities: ["Canal views", "Co-working lounge", "Pool", "Gym"],
    address: "Bay Square, Building 9",
    city: "Dubai",
    area: "Business Bay",
    latitude: 25.1857,
    longitude: 55.2797,
    agentSlug: "amara-okafor",
    photos: ["1502672260266-1c1ef2d93688", "1586023492125-27b2c045efd7", "1560185007-cde436f6a4d0"],
  },
  {
    slug: "hillside-family-home",
    title: "Hillside Family Home",
    tagline: "Room to grow, park on the doorstep",
    description: "A bright five-bedroom family home backing onto the central park, with a large lawn and play area.",
    type: "HOUSE",
    purpose: "SALE",
    featured: false,
    priceCents: 495_000_000n,
    bedrooms: 5,
    bathrooms: 5,
    areaSqft: 5400,
    yearBuilt: 2021,
    parking: 2,
    amenities: ["Park backing", "Garden", "Maid's room", "Community pool", "Schools nearby"],
    address: "Maple 2, Dubai Hills Estate",
    city: "Dubai",
    area: "Dubai Hills",
    latitude: 25.1095,
    longitude: 55.2452,
    tourUrl: "/tours/lebombo.jpg", // CC0 panorama by Poly Haven (sample, not this listing)
    agentSlug: "sofia-marlowe",
    photos: ["1568605114967-8130f3a36994", "1570129477492-45c003edd2be", "1564013799919-ab600027ffc6"],
  },
  {
    slug: "atrium-commercial-suite",
    title: "Atrium Commercial Suite",
    tagline: "Grade-A office with a view",
    description: "A fitted 8,000 sqft office floor with glass meeting rooms, a reception atrium and dedicated parking.",
    type: "COMMERCIAL",
    purpose: "RENT",
    featured: false,
    status: "UNDER_OFFER",
    priceCents: 6_800_000n,
    bedrooms: 0,
    bathrooms: 4,
    areaSqft: 8000,
    yearBuilt: 2017,
    parking: 12,
    amenities: ["Fitted", "Reception", "Meeting rooms", "24/7 access", "Metro link"],
    address: "Gate District, Building 4",
    city: "Dubai",
    area: "DIFC",
    latitude: 25.2131,
    longitude: 55.2796,
    agentSlug: "daniel-reyes",
    photos: ["1497366216548-37526070297c", "1554995207-c18c203602cb"],
  },
];

const testimonials = [
  { author: "Lena & Marcus H.", role: "Bought in Palm Jumeirah", quote: "They found us a home that wasn't even on the market. The whole process felt effortless.", photoUrl: img("1494790108377-be9c29b29330") },
  { author: "James O.", role: "Investor", quote: "Sharp, honest advice on yields. Three properties later, I wouldn't work with anyone else.", photoUrl: img("1507003211169-0a1dd7228f2d") },
  { author: "Priya S.", role: "Rented in Al Barari", quote: "Viewing to keys in nine days. Genuinely the smoothest move we've ever made.", photoUrl: null },
];

const settings: Record<string, string> = {
  companyName: "Aurelia Estates",
  phone: "+1 555 0100",
  whatsapp: "+15550100",
  email: "hello@aurelia.example",
  officeAddress: "Level 12, Gate Avenue, DIFC, Dubai",
};

async function main() {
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

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@aurelia.local";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "change-me-locally";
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
