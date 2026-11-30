import { Friendship } from './models/Friendship';

export interface FriendsPort {
  areFriends(a: string, b: string): Promise<boolean>;
  /** True if either user has blocked the other. */
  isBlocked(a: string, b: string): Promise<boolean>;
  friendIds(userId: string): Promise<string[]>;
}

export const dbFriends: FriendsPort = {
  async areFriends(a, b) {
    return !!(await Friendship.exists({
      status: 'accepted',
      $or: [{ requester: a, recipient: b }, { requester: b, recipient: a }],
    }));
  },
  async isBlocked(a, b) {
    return !!(await Friendship.exists({
      status: 'blocked',
      $or: [{ requester: a, recipient: b }, { requester: b, recipient: a }],
    }));
  },
  async friendIds(userId) {
    const rows = await Friendship.find({ status: 'accepted', $or: [{ requester: userId }, { recipient: userId }] }).lean();
    return rows.map((r) => String(String(r.requester) === userId ? r.recipient : r.requester));
  },
};
