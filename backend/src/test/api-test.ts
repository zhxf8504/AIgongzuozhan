/**
 * API测试脚本
 * 测试所有后端API端点（Mock模式）
 */

const API_BASE = 'http://localhost:3001';

// ANSI颜色代码
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

let testsPassed = 0;
let testsFailed = 0;
let authToken = '';

// 辅助函数
function log(msg: string, color = colors.reset) {
  console.log(`${color}${msg}${colors.reset}`);
}

function success(msg: string) {
  testsPassed++;
  log(`✅ ${msg}`, colors.green);
}

function fail(msg: string, error?: any) {
  testsFailed++;
  log(`❌ ${msg}`, colors.red);
  if (error) {
    console.error(error);
  }
}

function section(title: string) {
  console.log('');
  log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`, colors.cyan);
  log(`  ${title}`, colors.cyan);
  log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`, colors.cyan);
}

async function request(method: string, path: string, body?: any, token?: string) {
  const headers: any = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data: any = await response.json();
  return { status: response.status, data };
}

// 测试函数
async function testHealthCheck() {
  section('Test 1: Health Check');
  try {
    const { status, data } = await request('GET', '/health');
    if (status === 200 && data.status === 'ok') {
      success('Health check passed');
      log(`  Mode: ${data.mode}`, colors.blue);
      log(`  Version: ${data.version}`, colors.blue);
    } else {
      fail('Health check failed', data);
    }
  } catch (error) {
    fail('Health check request failed', error);
  }
}

async function testRegister() {
  section('Test 2: User Registration');
  try {
    const newUser = {
      email: `test${Date.now()}@example.com`,
      phone: `138${Math.floor(Math.random() * 100000000)}`,
      password: 'test123456',
    };

    const { status, data } = await request('POST', '/api/auth/register', newUser);

    if (status === 201 && data.user) {
      success('User registration successful');
      log(`  User ID: ${data.user.id}`, colors.blue);
      log(`  Email: ${data.user.email}`, colors.blue);
      log(`  Status: ${data.user.status}`, colors.blue);
      log(`  Bonus Points: ${data.user.bonusPoints}`, colors.blue);
    } else {
      fail('User registration failed', data);
    }
  } catch (error) {
    fail('Registration request failed', error);
  }
}

async function testLogin() {
  section('Test 3: User Login (Admin Account)');
  try {
    const credentials = {
      email: 'admin@example.com',
      password: 'admin123',
    };

    const { status, data } = await request('POST', '/api/auth/login', credentials);

    if (status === 200 && data.token) {
      success('Admin login successful');
      authToken = data.token;
      log(`  Token: ${data.token.substring(0, 50)}...`, colors.blue);
      log(`  User: ${data.user.email}`, colors.blue);
      log(`  Role: ${data.user.role}`, colors.blue);
      log(`  Points: ${data.user.points}`, colors.blue);
    } else {
      fail('Admin login failed', data);
    }
  } catch (error) {
    fail('Login request failed', error);
  }
}

async function testGetMe() {
  section('Test 4: Get Current User Info');
  try {
    const { status, data } = await request('GET', '/api/auth/me', undefined, authToken);

    if (status === 200 && data.user) {
      success('Get user info successful');
      log(`  Email: ${data.user.email}`, colors.blue);
      log(`  Points: ${data.user.points}`, colors.blue);
      log(`  Status: ${data.user.status}`, colors.blue);
    } else {
      fail('Get user info failed', data);
    }
  } catch (error) {
    fail('Get user info request failed', error);
  }
}

async function testGetBalance() {
  section('Test 5: Get Points Balance');
  try {
    const { status, data } = await request('GET', '/api/points/balance', undefined, authToken);

    if (status === 200 && typeof data.balance === 'number') {
      success('Get balance successful');
      log(`  Balance: ${data.balance}`, colors.blue);
      log(`  Total Recharged: ${data.totalRecharged}`, colors.blue);
      log(`  Total Consumed: ${data.totalConsumed}`, colors.blue);
    } else {
      fail('Get balance failed', data);
    }
  } catch (error) {
    fail('Get balance request failed', error);
  }
}

async function testConsumePoints() {
  section('Test 6: Consume Points');
  try {
    const consumeData = {
      amount: 10,
      description: '测试消耗 - 生成图片',
      relatedId: 'test_gen_123',
    };

    const { status, data } = await request('POST', '/api/points/consume', consumeData, authToken);

    if (status === 200 && data.balanceAfter) {
      success('Consume points successful');
      log(`  Consumed: ${data.consumed}`, colors.blue);
      log(`  Balance After: ${data.balanceAfter}`, colors.blue);
    } else {
      fail('Consume points failed', data);
    }
  } catch (error) {
    fail('Consume points request failed', error);
  }
}

async function testGetRecords() {
  section('Test 7: Get Points Records');
  try {
    const { status, data } = await request('GET', '/api/points/records?limit=10', undefined, authToken);

    if (status === 200 && Array.isArray(data.records)) {
      success('Get points records successful');
      log(`  Records Count: ${data.records.length}`, colors.blue);
      if (data.records.length > 0) {
        log(`  Latest Record:`, colors.blue);
        log(`    Type: ${data.records[0].type}`, colors.blue);
        log(`    Amount: ${data.records[0].amount}`, colors.blue);
      }
    } else {
      fail('Get points records failed', data);
    }
  } catch (error) {
    fail('Get records request failed', error);
  }
}

async function testUploadBase64() {
  section('Test 8: Upload Base64 Image (Mock)');
  try {
    // 生成一个简单的1x1像素透明PNG Base64
    const mockBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const { status, data } = await request('POST', '/api/upload/base64', { image: mockBase64 }, authToken);

    if (status === 200 && data.url) {
      success('Upload image successful (mock)');
      log(`  URL: ${data.url}`, colors.blue);
    } else {
      fail('Upload image failed', data);
    }
  } catch (error) {
    fail('Upload image request failed', error);
  }
}

async function testAdminGetUsers() {
  section('Test 9: Admin - Get Users List');
  try {
    const { status, data } = await request('GET', '/api/admin/users?limit=10', undefined, authToken);

    if (status === 200 && Array.isArray(data.users)) {
      success('Get users list successful');
      log(`  Total Users: ${data.pagination.total}`, colors.blue);
      log(`  Returned: ${data.users.length}`, colors.blue);
    } else {
      fail('Get users list failed', data);
    }
  } catch (error) {
    fail('Get users list request failed', error);
  }
}

async function testAdminGetStats() {
  section('Test 10: Admin - Get Statistics');
  try {
    const { status, data } = await request('GET', '/api/admin/stats', undefined, authToken);

    if (status === 200 && data.users) {
      success('Get statistics successful');
      log(`  Total Users: ${data.users.total}`, colors.blue);
      log(`  Active Users: ${data.users.active}`, colors.blue);
      log(`  Reviewing Users: ${data.users.reviewing}`, colors.blue);
    } else {
      fail('Get statistics failed', data);
    }
  } catch (error) {
    fail('Get statistics request failed', error);
  }
}

async function testUnauthorizedAccess() {
  section('Test 11: Unauthorized Access (No Token)');
  try {
    const { status, data } = await request('GET', '/api/points/balance');

    if (status === 401) {
      success('Correctly rejected unauthorized access');
      log(`  Error: ${data.error}`, colors.blue);
    } else {
      fail('Should have rejected unauthorized access', data);
    }
  } catch (error) {
    fail('Unauthorized access test failed', error);
  }
}

async function testInvalidToken() {
  section('Test 12: Invalid Token');
  try {
    const { status, data } = await request('GET', '/api/points/balance', undefined, 'invalid-token-123');

    if (status === 403) {
      success('Correctly rejected invalid token');
      log(`  Error: ${data.error}`, colors.blue);
    } else {
      fail('Should have rejected invalid token', data);
    }
  } catch (error) {
    fail('Invalid token test failed', error);
  }
}

// 主测试流程
async function runTests() {
  console.log('');
  log('╔════════════════════════════════════════════════════════╗', colors.cyan);
  log('║                                                        ║', colors.cyan);
  log('║      炫彩智星AI短剧工作站 - API 测试套件              ║', colors.cyan);
  log('║                                                        ║', colors.cyan);
  log('╚════════════════════════════════════════════════════════╝', colors.cyan);
  console.log('');
  log('🚀 Starting API tests...', colors.yellow);
  log(`📡 API Base URL: ${API_BASE}`, colors.yellow);
  console.log('');

  // 等待服务器启动
  log('⏳ Waiting for server to be ready...', colors.yellow);
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // 执行所有测试
  await testHealthCheck();
  await testRegister();
  await testLogin();
  await testGetMe();
  await testGetBalance();
  await testConsumePoints();
  await testGetRecords();
  await testUploadBase64();
  await testAdminGetUsers();
  await testAdminGetStats();
  await testUnauthorizedAccess();
  await testInvalidToken();

  // 测试总结
  console.log('');
  log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', colors.cyan);
  log('  Test Summary', colors.cyan);
  log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', colors.cyan);
  console.log('');

  const total = testsPassed + testsFailed;
  const passRate = ((testsPassed / total) * 100).toFixed(1);

  log(`Total Tests: ${total}`, colors.blue);
  log(`Passed: ${testsPassed}`, colors.green);
  log(`Failed: ${testsFailed}`, colors.red);
  log(`Pass Rate: ${passRate}%`, colors.yellow);

  console.log('');

  if (testsFailed === 0) {
    log('🎉 All tests passed!', colors.green);
  } else {
    log('⚠️  Some tests failed. Please check the errors above.', colors.yellow);
  }

  console.log('');
  process.exit(testsFailed > 0 ? 1 : 0);
}

// 运行测试
runTests().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
