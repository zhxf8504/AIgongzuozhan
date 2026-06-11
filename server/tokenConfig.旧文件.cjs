/**
 * 令牌配置文件
 *
 * 🔒 安全提示：
 * - 此文件包含敏感API密钥，已被 .gitignore 忽略
 * - 请勿将此文件上传到代码仓库或分享给他人
 *
 * 📖 使用说明：
 * 1. 在下方数组中添加你的多个API令牌
 * 2. 每个服务建议配置 2-3 个令牌以提升并发能力
 * 3. 可以使用不同账号的令牌
 * 4. 修改后需要重启服务器
 *
 * 📚 详细文档：server/TOKEN-POOL-GUIDE.md
 */

module.exports = {
  // ========== KegeAI API 令牌 ==========
  // 获取方式：https://api.kegeai.top
  kegeai: [
    'sk-TnkkX5hqGfG5U7Ajt9qtD6fiNhiJr03QDpJUsdUlxYKn2THm',
    'sk-zzW1F1Eppuee7krSzUlRdR6N5cgdbApKpRpRTVsBD50hvlGA',
    'sk-N9zGO64diPXtETNbK6S7Ajr3eC9OdBK1xL2Ygmr7WsIZV4Qm',
    'sk-ADfnhhV85HrHwgAgpFoalI3BOWI6csfs4Du9DY132Wqn6DVF',
    'sk-mRNMv0cQjJUqlMrPyRpPC630MQbVMwawI3gAJ3FeM1sEEzoh',
    'sk-ttH1LLCKfjs36uGWrcNYzsw2dpTsELGSgW9DMsVmOIjHnhNq',
    'sk-s2zU4cBDd9ZNk5reMwPVtUEQNyVlH1lcABNsvvZkVF1UuXY2',
    'sk-GFhADyOSxU3TSnQoIUHczjiopyGCIKbYXAUh8otB8Fg9HMeD',
    'sk-YiYa7tVNQJfLtoxoBAdVkxws83xSnZUqhZwAsMbsRbujiskE',
    'sk-im9sttiQ1FB5Gsb9wOCaHpGfmg7I8dfdQyRoRXnYJNw0Bvvk',
    // 添加更多令牌...
  ],

  // ========== 火山引擎 API 令牌 ==========
  // 获取方式：https://console.volcengine.com
  volcano: [
    '50201278-fa96-48bf-91ef-b6b01a541ccc', // 现有令牌（保留）
    'b3a87a79-f3bb-4a0c-80c7-ea3ff6526a37',
    'e243352b-6909-4cff-9ab1-9373bed22a17',
    '84e25b60-5657-4e54-847c-061676fb3327',
    '6a897a0b-ba95-4387-8178-2c7961134917',
    'a10d7ac4-ca79-464c-8171-77ffdf216f00',
  ],

  // ========== 海螺(MiniMax) API 令牌 ==========
  // 获取方式：https://api.minimax.chat
  minimax: [
    'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJHcm91cE5hbWUiOiLml6XnhafluILngqvlvanmmbrmmJ_kvKDlqpIiLCJVc2VyTmFtZSI6IuaXpeeFp-W4gueCq-W9qeaZuuaYn-S8oOWqkiIsIkFjY291bnQiOiIiLCJTdWJqZWN0SUQiOiIyMDAwMDk4MzE4MTE3NTA3MTg2IiwiUGhvbmUiOiIxNzc2MzM5NTY5MSIsIkdyb3VwSUQiOiIyMDAwMDk4MzE4MTEzMzEyODgyIiwiUGFnZU5hbWUiOiIiLCJNYWlsIjoiIiwiQ3JlYXRlVGltZSI6IjIwMjUtMTItMjQgMTA6MjQ6MjQiLCJUb2tlblR5cGUiOjEsImlzcyI6Im1pbmltYXgifQ.US5tYrmsvkggbiWLa8MSaTsEFSVB1szJY-bSoFx2A7Ia5Orghj5APJOkFVrzmEpVQejoSHmKihGAtmWppwsxdySVce96-5_4YJWfzN40olsFfX3Xw3eDQxyRj3O9H4mizf9RegUU5wsJRjHqQBCIX208ZTuCwfou0WaWShTxOwEAKLm6aRuEOU5w29PFGj4_y6yGIdivcGKqjg2sn4JU-iIJC0eYmgFB-q2gnep6vsdzfbfzvpdvKFv6nlfAxLM-22EmT_OpwD4hv_d7PZKi6rsbmkLEVjIkaV9xnXwSC6IsB9At7g8zu6QXNbHMfnU6dpQGyf6g08x1gDh1yP4kug',
    'sk-api-phq3kp2nAI66rPIwle8FaXcyYIILcgW7ywwV5FtEpfV_KkGXiKNpZFJqIsBMpYyV0AqePTBXjiy27e8WlbY8k34zi56_oqZdCmkkOQH9E90oSztyOdhhdME',
    'sk-api-WfEvjiJhI7sv_OKWQSG7U5Bzk0ln3a-n0hhmBD4sN0PZjfwoneY5Q2zAhdonRy1iAZ8_cycia73Tv7PSi9vzH-8rFjnt1Q2wEB8hzcGNCG951YmvRqvy23E',
    // 添加更多令牌...
  ]
};
