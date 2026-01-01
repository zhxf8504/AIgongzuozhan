import { mockDb } from '../database/mockDb';
import { UserPoints, PointsRecord } from './types';

export class PointsModel {
  static async initUserPoints(userId: number, initialPoints: number = 0): Promise<UserPoints> {
    return await mockDb.initUserPoints(userId, initialPoints);
  }

  static async getBalance(userId: number): Promise<number> {
    return await mockDb.getBalance(userId);
  }

  static async addPoints(
    userId: number,
    amount: number,
    type: 'recharge' | 'bonus' | 'adjust',
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    return await mockDb.addPoints(userId, amount, type, description, relatedId);
  }

  static async consumePoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    return await mockDb.consumePoints(userId, amount, description, relatedId);
  }

  static async getRecords(
    userId: number,
    limit: number = 50,
    offset: number = 0
  ): Promise<PointsRecord[]> {
    return await mockDb.getRecords(userId, limit, offset);
  }

  static async getStats(userId: number): Promise<UserPoints | null> {
    return await mockDb.getStats(userId);
  }

  static async rechargePoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    return await mockDb.addPoints(userId, amount, 'recharge', description, relatedId);
  }
}
