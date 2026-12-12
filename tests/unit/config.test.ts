import { describe, expect, it } from 'vitest';
import astroConfig from '../../astro.config.mjs';

describe('astro config', () => {
  it('canonical site 是工具站網域（Q6）', () => {
    expect(astroConfig.site).toBe('https://dicom-playground.chin0.com');
  });
});
