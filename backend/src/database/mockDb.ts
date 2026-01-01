import { User, UserPoints, PointsRecord } from '../models/types';

/**
 * Mock数据存储（内存）
 * 用于测试环境，不依赖PostgreSQL
 */
class MockDatabase {
  private users: User[] = [];
  private userPoints: Map<number, UserPoints> = new Map();
  private pointsRecords: PointsRecord[] = [];
  private userId = 1;
  private recordId = 1;

  constructor() {
    // 预置管理员账号 (password: admin123)
    this.users.push({
      id: 1,
      email: 'admin@example.com',
      phone: '13800000000',
      password_hash: '$2b$10$4iJK9a9tkhy4WX..198Ree0UftMyQATtu.IVhxuZrZ4kCdRcPU1VO',
      role: 'admin',
      status: 'active',
      created_at: new Date(),
      updated_at: new Date(),
    });

    // 预置测试用户 (password: admin123)
    this.users.push({
      id: 2,
      email: 'user@example.com',
      phone: '13900000000',
      password_hash: '$2b$10$4iJK9a9tkhy4WX..198Ree0UftMyQATtu.IVhxuZrZ4kCdRcPU1VO',
      role: 'user',
      status: 'active',
      created_at: new Date(),
      updated_at: new Date(),
    });

    // 初始化点数
    this.userPoints.set(1, {
      user_id: 1,
      balance: 100000,
      total_recharged: 100000,
      total_consumed: 0,
      updated_at: new Date(),
    });

    this.userPoints.set(2, {
      user_id: 2,
      balance: 10000,
      total_recharged: 10000,
      total_consumed: 0,
      updated_at: new Date(),
    });

    this.userId = 3; // 下一个用户ID
  }

  // User operations
  async createUser(email: string, phone: string, password_hash: string): Promise<User> {
    const user: User = {
      id: this.userId++,
      email,
      phone,
      password_hash,
      role: 'user',
      status: 'reviewing',
      created_at: new Date(),
      updated_at: new Date(),
    };
    this.users.push(user);
    return user;
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.users.find((u) => u.email === email) || null;
  }

  async findUserByPhone(phone: string): Promise<User | null> {
    return this.users.find((u) => u.phone === phone) || null;
  }

  async findUserById(id: number): Promise<User | null> {
    return this.users.find((u) => u.id === id) || null;
  }

  async getUserById(id: number): Promise<User | null> {
    return this.users.find((u) => u.id === id) || null;
  }

  async updateUserPassword(id: number, password_hash: string): Promise<User | null> {
    const user = this.users.find((u) => u.id === id);
    if (user) {
      user.password_hash = password_hash;
      user.updated_at = new Date();
      return user;
    }
    return null;
  }

  async updateUserStatus(id: number, status: 'reviewing' | 'active' | 'disabled'): Promise<User | null> {
    const user = this.users.find((u) => u.id === id);
    if (user) {
      user.status = status;
      user.updated_at = new Date();
      return user;
    }
    return null;
  }

  async listUsers(limit: number = 20, offset: number = 0, status?: string): Promise<User[]> {
    let filtered = this.users;
    if (status) {
      filtered = filtered.filter((u) => u.status === status);
    }
    return filtered.slice(offset, offset + limit);
  }

  async countUsers(status?: string): Promise<number> {
    if (status) {
      return this.users.filter((u) => u.status === status).length;
    }
    return this.users.length;
  }

  // Points operations
  async initUserPoints(userId: number, initialPoints: number): Promise<UserPoints> {
    const points: UserPoints = {
      user_id: userId,
      balance: initialPoints,
      total_recharged: initialPoints,
      total_consumed: 0,
      updated_at: new Date(),
    };
    this.userPoints.set(userId, points);
    return points;
  }

  async getBalance(userId: number): Promise<number> {
    return this.userPoints.get(userId)?.balance || 0;
  }

  async addPoints(
    userId: number,
    amount: number,
    type: 'recharge' | 'bonus' | 'adjust',
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    const points = this.userPoints.get(userId);
    if (!points) {
      throw new Error('User points not found');
    }

    points.balance += amount;
    points.total_recharged += amount;
    points.updated_at = new Date();

    const record: PointsRecord = {
      id: this.recordId++,
      user_id: userId,
      type,
      amount,
      balance_after: points.balance,
      description,
      related_id: relatedId,
      created_at: new Date(),
    };

    this.pointsRecords.push(record);
    return record;
  }

  async consumePoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    const points = this.userPoints.get(userId);
    if (!points) {
      throw new Error('User points not found');
    }

    if (points.balance < amount) {
      throw new Error('Insufficient points balance');
    }

    points.balance -= amount;
    points.total_consumed += amount;
    points.updated_at = new Date();

    const record: PointsRecord = {
      id: this.recordId++,
      user_id: userId,
      type: 'consume',
      amount: -amount,
      balance_after: points.balance,
      description,
      related_id: relatedId,
      created_at: new Date(),
    };

    this.pointsRecords.push(record);
    return record;
  }

  async getRecords(userId: number, limit: number = 50, offset: number = 0): Promise<PointsRecord[]> {
    return this.pointsRecords
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
      .slice(offset, offset + limit);
  }

  async getStats(userId: number): Promise<UserPoints | null> {
    return this.userPoints.get(userId) || null;
  }

  // 重置数据（用于测试）
  reset() {
    this.users = [];
    this.userPoints.clear();
    this.pointsRecords = [];
    this.userId = 1;
    this.recordId = 1;
  }
}

export const mockDb = new MockDatabase();
