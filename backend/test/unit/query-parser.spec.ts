import { Controller, Get, Query } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { createApplication } from '../../src/app.factory';

@Controller('probe')
class ProbeController {
  @Get()
  read(@Query() query: unknown) {
    return query;
  }
}

describe('Express 5 query parsing keeps the Express 4 qs behavior', () => {
  it('parses nested and bracket array keys', async () => {
    process.env.JWT_SECRET = 'unit-test-only';
    process.env.DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';
    const app = await createApplication({
      logger: false,
      appFactory: async () => (await Test.createTestingModule({ controllers: [ProbeController] }).compile()).createNestApplication(),
    });
    await app.init();
    const res = await request(app.getHttpServer()).get('/api/v1/probe?a[b]=1&c[]=2&c[]=3&d=4');
    await app.close();
    expect(res.body).toEqual({ a: { b: '1' }, c: ['2', '3'], d: '4' });
  });
});
