import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { admins, listings, siteSettings } from '../db/schema.ts';
import { hashPassword } from './security.ts';

export const SAMPLE_LISTINGS = [
  {
    gameType: 'free_fire' as const,
    title: 'Grandmaster Season Vault — Level 74',
    description:
      'Clean India server account held by original owner with verified recovery email swap ready. Includes full incubator outfits, maxed Evo AR collection, and multiple Heroic/Grandmaster season emblems. Zero ban or suspension history.',
    priceInr: 14500,
    status: 'available' as const,
    published: true,
    featured: true,
    level: 74,
    rank: 'Grandmaster',
    diamondsOrRobux: 2450,
    rareItems:
      'Sakura Hip Hop Archive, Blue Flame Draco AK Max, Cobra Rage Bundle, Angelic Pants (Blue), 6x Gun Skins Max',
    region: 'India',
    screenshots: [
      '/src/assets/images/ff_account_grandmaster_1797764090566.jpg',
      '/src/assets/images/ff_account_evo_1797764090016.jpg',
    ],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
  {
    gameType: 'free_fire' as const,
    title: 'Cobalt Criminal Tactical ID — Level 68',
    description:
      'Balanced competitive Free Fire ID with rare tactical bundles, clean KD ratio, and active Guild Officer slot. Supports full bind handover during live order chat.',
    priceInr: 8900,
    status: 'available' as const,
    published: true,
    featured: true,
    level: 68,
    rank: 'Heroic',
    diamondsOrRobux: 1120,
    rareItems:
      'Blue Criminal Bundle, Megalodon Alpha Scar Lv.5, Arctic Blue Bundle, Booyah Day Emote Set',
    region: 'India',
    screenshots: [
      '/src/assets/images/ff_account_criminal_1797764088892.jpg',
      '/src/assets/images/ff_account_grandmaster_1797764090566.jpg',
    ],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
  {
    gameType: 'free_fire' as const,
    title: 'Obsidian Evo Armory — Level 71',
    description:
      'Collector-focused Free Fire ID centered on rare weapon skins and mythic evo upgrades. Ready for step-by-step account transfer checklist upon payment verification.',
    priceInr: 11200,
    status: 'available' as const,
    published: true,
    featured: false,
    level: 71,
    rank: 'Master',
    diamondsOrRobux: 840,
    rareItems:
      'Predatory Cobra MP40 Max, Destiny Guardian XM8 Lv.6, Scorpio Shatter M1014, White Shadow Bundle',
    region: 'India',
    screenshots: ['/src/assets/images/ff_account_evo_1797764090016.jpg'],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
  {
    gameType: 'free_fire' as const,
    title: 'Starter Rank Push Account — Level 52',
    description:
      'Budget-friendly ranked Free Fire ID ideal for players seeking an immediate Level 50+ jump with clean loadout presets and unspent diamonds.',
    priceInr: 2950,
    status: 'available' as const,
    published: true,
    featured: false,
    level: 52,
    rank: 'Diamond IV',
    diamondsOrRobux: 620,
    rareItems: 'Street Boy Bundle, Mechanical MP40, 2x Elite Pass Archives, Custom Room Cards (8)',
    region: 'India',
    screenshots: ['/src/assets/images/ff_account_criminal_1797764088892.jpg'],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
  {
    gameType: 'roblox' as const,
    title: 'Korblox Crystal Collector — 2019 Vintage',
    description:
      'Established 2019 Roblox account featuring Korblox-style collector aesthetics, rare limited UGC & avatar items, and clean moderation standing. Email transfer supported through private order chat.',
    priceInr: 18500,
    status: 'available' as const,
    published: true,
    featured: true,
    level: 2019,
    rank: 'Verified Trader',
    diamondsOrRobux: 4250,
    rareItems:
      'Amethyst Royal Crown, Cobalt Crystal Pauldrons, Limited Shards Pack, 18+ Rare Avatar Accessories',
    region: 'Global',
    screenshots: [
      '/src/assets/images/roblox_account_korblox_1797764086147.jpg',
      '/src/assets/images/roblox_account_headless_1797764090314.jpg',
    ],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
  {
    gameType: 'roblox' as const,
    title: 'Neon Fedora & Blade Vault — 2021 ID',
    description:
      'Clean Roblox trading and avatar account bundled with limited-run accessories, energy katana gear, and active Robux balance remaining on account.',
    priceInr: 9400,
    status: 'available' as const,
    published: true,
    featured: true,
    level: 2021,
    rank: 'Active Limiteds',
    diamondsOrRobux: 1980,
    rareItems:
      'Iridescent Violet Fedora, Electric Katana Pack, Chrome Visor Set, Gamepasses in Blox Fruits & Brookhaven',
    region: 'Global',
    screenshots: ['/src/assets/images/roblox_account_headless_1797764090314.jpg'],
    history: [
      {
        at: new Date().toISOString(),
        actor: 'system',
        action: 'Initial catalog listing added (no transaction history)',
      },
    ],
  },
];

export async function runSafeBootstrap(): Promise<void> {
  try {
    // 1. Default settings
    const defaultSettings = [
      { key: 'payment_upi_id', value: process.env['PAYMENT_UPI_ID'] || '' },
      { key: 'accept_google_play_redeem', value: 'true' },
      { key: 'auto_verify_enabled', value: 'true' },
      { key: 'marketplace_notice', value: 'Verify game terms of service before purchasing or transferring third-party accounts.' },
    ];
    for (const s of defaultSettings) {
      await db.insert(siteSettings).values(s).onConflictDoNothing({ target: siteSettings.key });
    }

    // 2. Env-configured admin (if supplied via Settings -> Secrets)
    const envAdminPassword = process.env['ADMIN_INITIAL_PASSWORD']?.trim();
    const envAdminUser = (process.env['ADMIN_INITIAL_USERNAME'] || 'admin').trim().toLowerCase();
    if (envAdminPassword) {
      const [existingAdmin] = await db
        .select()
        .from(admins)
        .where(eq(admins.username, envAdminUser))
        .limit(1);
      if (!existingAdmin) {
        await db.insert(admins).values({
          username: envAdminUser,
          displayName: 'NEXTRON Owner',
          passwordHash: hashPassword(envAdminPassword),
        });
      }
    }

    // 3. One-time initial catalog showcase (NO fake orders, payments, buyers, or chats)
    const [sentinel] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'initial_catalog_seeded'))
      .limit(1);
    if (!sentinel) {
      const existingListings = await db.select({ id: listings.id }).from(listings).limit(1);
      if (existingListings.length === 0) {
        await db.insert(listings).values(SAMPLE_LISTINGS);
      }
      await db
        .insert(siteSettings)
        .values({ key: 'initial_catalog_seeded', value: 'true' })
        .onConflictDoNothing({ target: siteSettings.key });
    }
  } catch (error) {
    console.error('Bootstrap seed skipped due to error:', error);
  }
}
