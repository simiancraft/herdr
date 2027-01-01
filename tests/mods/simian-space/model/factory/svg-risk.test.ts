import { expect, test } from 'bun:test';
import { gzipSync } from 'node:zlib';
import { inspectFactoryPictureBytes } from '../../../../../src/mods/simian-space/model/factory/picture-header.ts';
import {
  SVG_EFFECT_NOTICE,
  SVG_UNCLEAR_NOTICE,
  svgRisk,
} from '../../../../../src/mods/simian-space/model/factory/svg-risk.ts';

const svg = (inside: string, more = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="36"${more}>${inside}</svg>`;
const EFFECT = svg('<filter id="f"><feDisplacementMap scale="9"/></filter>');
const PLAIN = svg('<circle r="9"/>');
const base64 = (text: string | Uint8Array) => Buffer.from(text).toString('base64');
const linking = (href: string) => svg(`<image width="9" height="9" ${href}/>`);

test('the effect is found under any prefix and in any case, and also where a comment only names it', () => {
  for (const inside of [
    '<feDisplacementMap/>',
    '<s:feDisplacementMap xmlns:s="http://www.w3.org/2000/svg"/>',
    '<fedisplacementmap/>',
    '<feDisplacementMap\n scale="2"></feDisplacementMap>',
    '<!-- feDisplacementMap -->',
    '<![CDATA[feDisplacementMap]]>',
  ])
    expect(svgRisk(svg(inside))).toBe(SVG_EFFECT_NOTICE);
});

test('the effect is found in a picture inside the picture, however it is written', () => {
  const twice = linking(`href="data:image/svg+xml;base64,${base64(EFFECT)}"`);
  for (const href of [
    `href="data:image/svg+xml;base64,${base64(EFFECT)}"`,
    `xlink:href='data:image/svg+xml;charset=utf-8;base64,${base64(EFFECT)}'`,
    `x:href = "data:text/plain;base64,${base64(EFFECT).replace(/.{40}/g, '$&\n  ')}"`,
    `href="data:image/svg+xml,${encodeURIComponent(EFFECT)}"`,
    `href="data:image/svg+xml,${EFFECT.replaceAll('<', '&lt;').replaceAll('"', '&#34;')}"`,
    `href="&#x64;ata:image/svg+xml;base64,${base64(EFFECT)}"`,
    `href="DATA:image/png;base64,${base64(EFFECT)}"`,
    `href="data:image/svg+xml;base64,${base64(twice)}"`,
    `title="href='#x'" href="data:image/svg+xml;base64,${base64(EFFECT)}"`,
  ])
    expect([href, svgRisk(linking(href))]).toEqual([href, SVG_EFFECT_NOTICE]);
});

test('what cannot be read for certain is refused', () => {
  for (const text of [
    `<!DOCTYPE svg [<!ENTITY x "y">]>${PLAIN}`,
    linking('href="other.svg"'),
    linking('xlink:href="/pictures/other.svg"'),
    linking('href="file:///pictures/other.svg"'),
    linking('href="https://example.com/other.svg"'),
    linking(`href="data:image/svg+xml;base64,${base64(gzipSync(EFFECT))}"`),
    linking('href="data:image/svg+xml;base64,*"'),
    linking('href="data:image/svg+xml,%ff%fe"'),
    svg('<use href="other.svg#part"/>'),
  ])
    expect([text, svgRisk(text)]).toEqual([text, SVG_UNCLEAR_NOTICE]);
});

test('ordinary pictures pass: gradients, parts used twice, web links, and photos inside', () => {
  for (const text of [
    PLAIN,
    svg('<defs><linearGradient id="a"/><linearGradient id="b" xlink:href="#a"/></defs>'),
    svg('<use href="#part"/><a href="https://example.com/"><text>x</text></a>'),
    svg('<filter id="f"><feGaussianBlur stdDeviation="2"/><feTurbulence/></filter>'),
    linking('href=""'),
    linking('href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="'),
    linking('href="data:image/jpeg;base64,/9j/4AAQSkZJRg=="'),
    linking(`href="data:image/svg+xml;base64,${base64(PLAIN)}"`),
    `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${PLAIN}`,
  ])
    expect([text, svgRisk(text)]).toEqual([text, null]);
});

test('the picture check refuses the effect, and every form of an SVG it does not read', () => {
  const bytes = (text: string) => new Uint8Array(Buffer.from(text));
  expect(inspectFactoryPictureBytes(bytes(PLAIN)).ok).toBe(true);
  expect(inspectFactoryPictureBytes(bytes(EFFECT))).toEqual({
    ok: false,
    message: SVG_EFFECT_NOTICE,
    closesApp: true,
  });
  const wide = Buffer.from(EFFECT, 'utf16le');
  for (const other of [
    new Uint8Array(gzipSync(EFFECT)),
    new Uint8Array(wide),
    new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), wide])),
    new Uint8Array(Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(wide).swap16()])),
  ])
    expect(inspectFactoryPictureBytes(other).ok).toBe(false);
});
