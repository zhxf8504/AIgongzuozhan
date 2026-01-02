import dotenv from 'dotenv';

// 加载环境变量
dotenv.config();

interface Config {
  port: number;
  database: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
  };
  cors: {
    origin: string;
  };
  ai: {
    kege: {
      apiKey: string;
      baseURL: string;
    };
    volcano: {
      apiKey: string;
      baseURL: string;
    };
    minimax: {
      apiKey: string;
      baseURL: string;
    };
    pollo: {
      apiKey: string;
      baseURL: string;
    };
  };
  upload: {
    serverUrl: string;
    batchUrl: string;
  };
  newUserBonusPoints: number;
  rateLimit: {
    windowMs: number;
    max: number;
  };
  nodeEnv: string;
}

export const config: Config = {
  port: parseInt(process.env.PORT || '3001', 10),

  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'dazzling_star',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'your-secret-key-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  },

  ai: {
    kege: {
      apiKey: process.env.KEGE_API_KEY || '',
      baseURL: process.env.KEGE_BASE_URL || 'https://api.kegeai.top/v1',
    },
    volcano: {
      apiKey: process.env.VOLCANO_API_KEY || '',
      baseURL: process.env.VOLCANO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    },
    minimax: {
      apiKey: process.env.MINIMAX_API_KEY || '',
      baseURL: process.env.MINIMAX_BASE_URL || 'https://api.minimaxi.chat/v1/video_generation',
    },
    pollo: {
      apiKey: process.env.POLLO_API_KEY || '',
      baseURL: process.env.POLLO_BASE_URL || 'https://api.pollo.ai',
    },
  },

  upload: {
    serverUrl: process.env.UPLOAD_SERVER_URL || 'https://juxian12345.cn/api/upload/image',
    batchUrl: process.env.UPLOAD_SERVER_BATCH_URL || 'https://juxian12345.cn/api/upload/images',
  },

  newUserBonusPoints: parseInt(process.env.NEW_USER_BONUS_POINTS || '100', 10),

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
  },

  nodeEnv: process.env.NODE_ENV || 'development',
};
