import mongoose from 'mongoose';
import { env } from '../config/env';
import { seedSystemCategories } from '../services/expense.service';
import { seedAdmin } from './seedAdmin';

async function main(): Promise<void> {
  try {
    await mongoose.connect(env.mongodbUri);
    const adminId = await seedAdmin({
      name: env.adminName,
      email: env.adminEmail,
      password: env.adminPassword,
    });
    await seedSystemCategories();
    // eslint-disable-next-line no-console
    console.log(`Admin account ${adminId} is ready.`);
    // eslint-disable-next-line no-console
    console.log('System expense categories are ready. No sample business data was created.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error('Initialization failed:', error);
  process.exitCode = 1;
});
