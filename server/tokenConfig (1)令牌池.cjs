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
    'sk-aRoqM2cTwCMTmPSHeaLyMV5srhV5pPZZhbzKoH0gtEJtCMYC',
    'sk-fmY9EWrphTqxyWUSOPkktXuaVHfB9NctxTnsY2AE6sb3nzP7',
    'sk-8fA5PfISvAfud5NACPV2sFM0XvrLhkrwGOWx9V8h9C4PoFqC',
    'sk-ISdtJ5XHZcb2qGz0QgFOnpiCr3JJQUD3Xt8ak3Pmm1ebn4Wv',
    'sk-JVJjmWbiWnwtmP0bIlcLM6KfuaJkbUnqKLRtNFPZwN7tGJ39',
    'sk-INyOdQmTVpK7tuIvVUk1oY1d4Klu6uvZ4huq6C8677pMwtuF',
    'sk-I22t3qMJt0zmgeZ5hISUzkR8jJ6IzgzJPUkbebMUaAqiJ0Zg',
    'sk-mzipFTrKbBA4d1Bj0Ovl63TyOpQH2rCFJ0jHbzJTQd8s1mV1',
    'sk-gvHnHGeG0Hco0rgMQhJiGOQUlIy1k1CqcgcwumOS9X92pO2N',
    'sk-CMkwxPYq9SCjZmaVdfsKmYBtTqA9zmpDBsBAITcKQii56k6K',
    'sk-HJnGe590gfHU7oNVAsXa84p5Mj9ZNFwaJPqM3bv633NOZyex',
    'sk-t61yVnUiOoKPjutxGUDV0rfSWqdoqyht8VcaFVApUuuret40',
    'sk-nSmBuRxg5c87aCAc6RTWrM53EfCn90ZnI0DfdvCAkEQbbkmq',
    'sk-mUmXqUseio048Bo5szHkPR161i0t9iXpPqkRx3b7aav36OFs',
    'sk-ivpwzczxLtCirR7iuKTrS4Gs3958o4vDmuJVb3fVtIZToCVM',
    'sk-QoSlIVjsWlBuxtuM2i8yWdZa6VgH8QVdwEWRx3WHD3DLVpSj',
    'sk-XEl0KM5uJHhI0mjm0gIjY2I7144PkMU9sHJQmPCIgyhAwRZj',
    'sk-Vw4h6LmUiRy4ELnPX0j1TpZWWR3mJmto49XHKgSsuL12SbD9',
    'sk-l3NEuq0atFSyWUNNLxl1ePDfvS9I5xraAyn19xR8MXi78fS2',
    'sk-QmaqvOHx1Wy2txxFuf51exzK87WVKmtxmNe9NMSIJ3CmAMuR',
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
    '24d21500-ddc7-4bcd-8f80-d99cae2b668f',
    'eb115fcb-9bdc-4dc5-ad3f-349b4d3994e3',
    '8509be14-8c50-4477-ae13-c67458b0a5b9',
    'a0fb71c4-efe3-4edc-878e-cc4510ac3e97',
    'a75b9dd1-4bb4-43d5-8186-802f7d28390c',
    'fe615fe9-4a9d-4c5b-83c5-0b950c3d9b86',
    '09c4458d-b693-486e-a254-5859b26946bd',
    '2b49641d-9b87-465d-95aa-a45a5487fe86',
    '3b27e33b-4c19-4f20-a986-407eec87f9b7',
    '667cd771-3c6f-429c-9e1e-d6f94c6cad45',
    'e690a43f-eb92-4ae6-a6b6-0ebb93e285c9',
    'd60b12d7-d7c8-4e5a-8043-0c3802ad47af',
    'ed29b8a6-3e15-481c-9ac9-032e77714ded',
    'a6178626-91c3-4d60-a696-79955642976d',
  ],

  // ========== 海螺(MiniMax) API 令牌 ==========
  // 获取方式：https://api.minimax.chat
  minimax: [
    'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJHcm91cE5hbWUiOiLml6XnhafluILngqvlvanmmbrmmJ_kvKDlqpIiLCJVc2VyTmFtZSI6IuaXpeeFp-W4gueCq-W9qeaZuuaYn-S8oOWqkiIsIkFjY291bnQiOiIiLCJTdWJqZWN0SUQiOiIyMDAwMDk4MzE4MTE3NTA3MTg2IiwiUGhvbmUiOiIxNzc2MzM5NTY5MSIsIkdyb3VwSUQiOiIyMDAwMDk4MzE4MTEzMzEyODgyIiwiUGFnZU5hbWUiOiIiLCJNYWlsIjoiIiwiQ3JlYXRlVGltZSI6IjIwMjUtMTItMjQgMTA6MjQ6MjQiLCJUb2tlblR5cGUiOjEsImlzcyI6Im1pbmltYXgifQ.US5tYrmsvkggbiWLa8MSaTsEFSVB1szJY-bSoFx2A7Ia5Orghj5APJOkFVrzmEpVQejoSHmKihGAtmWppwsxdySVce96-5_4YJWfzN40olsFfX3Xw3eDQxyRj3O9H4mizf9RegUU5wsJRjHqQBCIX208ZTuCwfou0WaWShTxOwEAKLm6aRuEOU5w29PFGj4_y6yGIdivcGKqjg2sn4JU-iIJC0eYmgFB-q2gnep6vsdzfbfzvpdvKFv6nlfAxLM-22EmT_OpwD4hv_d7PZKi6rsbmkLEVjIkaV9xnXwSC6IsB9At7g8zu6QXNbHMfnU6dpQGyf6g08x1gDh1yP4kug',
    'sk-api-phq3kp2nAI66rPIwle8FaXcyYIILcgW7ywwV5FtEpfV_KkGXiKNpZFJqIsBMpYyV0AqePTBXjiy27e8WlbY8k34zi56_oqZdCmkkOQH9E90oSztyOdhhdME',
    'sk-api-WfEvjiJhI7sv_OKWQSG7U5Bzk0ln3a-n0hhmBD4sN0PZjfwoneY5Q2zAhdonRy1iAZ8_cycia73Tv7PSi9vzH-8rFjnt1Q2wEB8hzcGNCG951YmvRqvy23E',
    'sk-api-VSqK_vkr8Z_8ECKOuu6gF0I0c8tM4hUj8Yr_84NJzqPVNWO9-qRzprOa4smt7vxzeNzNlItWOopshZRtvXJ1EueXjfDkuw4jlFmkWTRxQAzTyMz4WshlKYE',
    'sk-api-QH946auPTul9teM7feSVqWBIdQEAt5JGsScCi2z5x4lH68_rS6IOwBKmJhhUHDeb2bAdQBWFjZkcbQ2YwMrvANk0JakqbmaC6obfmRDO3P5xLlBml2S9Lr0',
    'sk-api-OWMXVj1NC7gMnr9WDA1ImfJcppSu6m4luorGDMjIhGk5Ga6txS1neEDJSuY5viEGzU3bN9cmESp30TdFIrnrcO9hFwEMVyQbCmUqlhIRxmfLGM3CdBtOriY',
    'sk-api-qYR5oYkVFyUs2AxoPiCAB0-uwImdxhQh8NzKC4Vd38Vz9ZDbG7JvF2UaQ-c48Iup6XKOIUVo0zDqkCkkgcA5Qaealp2GnoxyFc_8wrH4g5ccMrK9CqSlxC4',
    'sk-api-1MI3JyqMCXZb4Z-ZVdXbvVNu_F0m6X-EnywVEmozAXbCIW6cylxRzpp4904VuvpqNQJp-X32kj5vKVEpvR2BtzFS54YXUDV2RyoVZF2jZOtP1YpkYlZLXgI',
    'sk-api-lTVyThDPB_af2CZ8pWpyHO-V0TRN9ZBEuO5B56Lv-Pzf2noolzM1Y-IChE2sd_nVgi66fYLirvYUU4SxqnuajPOARFZwcYh-Nay1y4cnrN2_15aLYnTuYDM',
    // 添加更多令牌...
  ]
};