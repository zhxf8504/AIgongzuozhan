export interface User {
  id: number;
  email: string;
  phone: string;
  password_hash: string;
  role: 'user' | 'admin';
  status: 'reviewing' | 'active' | 'disabled';
  premium_features?: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

export interface UserPoints {
  user_id: number;
  balance: number;
  total_recharged: number;
  total_consumed: number;
  updated_at: Date;
}

export interface PointsRecord {
  id: number;
  user_id: number;
  type: 'recharge' | 'consume' | 'bonus' | 'adjust' | 'refund';
  amount: number;
  balance_after: number;
  description?: string;
  related_id?: string;
  // v4.5（问题三）：退款流水绑定原消费流水 ID，做退款幂等依据
  source_consume_record_id?: number;
  created_at: Date;
}

export interface RechargeOrder {
  id: number;
  order_no: string;
  user_id: number;
  amount: number;
  points: number;
  payment_method: 'alipay' | 'wechat';
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  trade_no?: string;
  paid_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Workflow {
  id: number;
  user_id: number;
  name: string;
  description?: string;
  data_json: any;
  thumbnail_url?: string;
  is_shared: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface PromptTemplate {
  id: number;
  user_id: number;
  name: string;
  prompt_text: string;
  type: string;
  is_shared: boolean;
  usage_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface Generation {
  id: number;
  user_id: number;
  type: 'image' | 'video';
  engine: string;
  model: string;
  prompt: string;
  result_url?: string;
  points_consumed: number;
  status: 'success' | 'failed';
  error_message?: string;
  created_at: Date;
}

export interface ApiLog {
  id: number;
  user_id?: number;
  endpoint: string;
  method: string;
  engine?: string;
  model?: string;
  status_code?: number;
  response_time_ms?: number;
  error_msg?: string;
  ip_address?: string;
  created_at: Date;
}
