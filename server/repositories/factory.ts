import type { Firestore } from 'firebase-admin/firestore';
import { CommunityRepository } from './CommunityRepository';
import { FirestoreRepository } from './FirestoreRepository';
import { MySqlRepository } from './MySqlRepository';

export function createCommunityRepository(firestoreDb: Firestore): CommunityRepository {
  const driver = (process.env.DB_DRIVER || 'firestore').toLowerCase();
  if (driver === 'mysql') {
    console.log('[NanCommunity] Initializing MySQL repository adapter');
    return new MySqlRepository();
  }
  console.log('[NanCommunity] Initializing Firestore repository adapter');
  return new FirestoreRepository(firestoreDb);
}
