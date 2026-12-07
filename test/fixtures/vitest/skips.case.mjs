import { test, expect } from 'vitest';
test('executed',()=>expect(true).toBe(true));
test.skip('required but skipped',()=>{});
test.todo('not implemented');
