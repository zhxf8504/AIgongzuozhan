import { mockDb } from '../database/mockDb';
import { User } from './types';

export class UserModel {
  static async create(email: string, phone: string, password_hash: string): Promise<User> {
    return await mockDb.createUser(email, phone, password_hash);
  }

  static async findByEmail(email: string): Promise<User | null> {
    return await mockDb.findUserByEmail(email);
  }

  static async findByPhone(phone: string): Promise<User | null> {
    return await mockDb.findUserByPhone(phone);
  }

  static async findById(id: number): Promise<User | null> {
    return await mockDb.findUserById(id);
  }

  static async updateStatus(id: number, status: 'reviewing' | 'active' | 'disabled'): Promise<User> {
    const user = await mockDb.updateUserStatus(id, status);
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  static async list(limit: number = 20, offset: number = 0, status?: string): Promise<User[]> {
    return await mockDb.listUsers(limit, offset, status);
  }

  static async count(status?: string): Promise<number> {
    return await mockDb.countUsers(status);
  }
}
