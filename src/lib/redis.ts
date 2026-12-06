import IORedis from "ioredis";

const globalForRedis = globalThis as unknown as {
  redisConnection: IORedis | undefined;
};

export function getRedisConnectionOptions() {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  return {
    url,
    maxRetriesPerRequest: null as null,
    enableReadyCheck: false,
  };
}

export function getRedisClient(): IORedis {
  if (!globalForRedis.redisConnection) {
    const url = process.env.REDIS_URL || "redis://localhost:6379";
    globalForRedis.redisConnection = new IORedis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
  }
  return globalForRedis.redisConnection;
}
