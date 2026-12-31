import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'postcss';

const base = 'src/editor/page.css';
const menus = 'src/editor/surfaces.css';
const sheet = parse(readFileSync(base, 'utf8'));

function tokens(selector: string) {
  const values: Record<string, string> = {};
  sheet.walkRules(selector, (rule) => {
    rule.walkDecls(/^--/, (decl) => {
      values[decl.prop] = decl.value;
    });
  });
  return values;
}

function luminance(hex = '') {
  assert.match(hex, /^#(?:[\da-f]{3}){1,2}$/i);
  const digits = hex.slice(1);
  const full = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits;
  const weights = [0.2126, 0.7152, 0.0722];
  return weights.reduce((sum, weight, i) => {
    const value = parseInt(full.slice(i * 2, i * 2 + 2), 16) / 255;
    const linear =
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return sum + weight * linear;
  }, 0);
}

function contrast(a?: string, b?: string) {
  const values = [luminance(a), luminance(b)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

test('control edges have 3:1 contrast in both themes', () => {
  const light = tokens(':root');
  const dark: typeof light = {
    ...light,
    ...tokens(":root[data-theme='dark']"),
  };
  for (const [theme, colors] of Object.entries({ light, dark })) {
    for (const surface of ['--bg', '--side']) {
      for (const edge of ['--edge', '--blue', '--danger']) {
        const ratio = contrast(colors[edge], colors[surface]);
        assert.ok(
          ratio >= 3,
          `${theme} ${edge} on ${surface} is ${ratio.toFixed(2)}:1`
        );
      }
    }
  }
});

test('every field shares one border and focus ring', () => {
  const styles: Record<string, string> = {};
  sheet.walkRules((rule) => {
    const selector = rule.selector.replace(/\s+/g, ' ');
    if (!/^(?::is\( ?)?input:not\(/.test(selector)) return;
    assert.match(selector, /select/);
    assert.match(selector, /textarea/);
    const state = selector.includes(':focus-visible') ? 'focus ' : '';
    rule.walkDecls((decl) => {
      styles[state + decl.prop] = decl.value;
    });
  });
  assert.equal(styles.border, '1px solid var(--edge)');
  assert.equal(styles['focus border-color'], 'var(--blue)');
  assert.equal(styles['focus outline-offset'], '-1px');
});

test('an invalid field turns its border and ring the error color', () => {
  let found = false;
  sheet.walkRules(/\[aria-invalid='true'\]/, (rule) => {
    found = true;
    const values: Record<string, string> = {};
    rule.walkDecls((decl) => {
      values[decl.prop] = decl.value;
    });
    assert.deepEqual(values, {
      'border-color': 'var(--danger)',
      'outline-color': 'var(--danger)',
    });
  });
  assert.ok(found);
});

test('error text takes its color from the theme', () => {
  for (const file of globSync('src/**/*.css')) {
    parse(readFileSync(file, 'utf8'), { from: file }).walkRules((rule) => {
      if (!/\[role='alert'\]|-error\b/.test(rule.selector)) return;
      rule.walkDecls('color', (decl) => {
        assert.match(decl.value, /^var\(--/, `${file}: ${rule.selector}`);
      });
    });
  }
});

test('feature styles leave field borders and focus rings alone', () => {
  // The selector's last part is the element it styles.
  const field = /(?:^|[\s>+~(,])(?:input|select|textarea)(?![\w-])[^\s>+~]*$/;
  for (const file of globSync('src/**/*.css')) {
    const path = file.replaceAll('\\', '/');
    parse(readFileSync(file, 'utf8'), { from: file }).walkRules((rule) => {
      for (const selector of rule.selectors) {
        // The shared rules start with the element. Range thumbs draw their own ring.
        if (path === base && /^(?::is\(|input|select|textarea)/.test(selector))
          continue;
        if (selector.startsWith('.difficulty-slider')) continue;
        // An open select's list is a panel, not a field.
        if (selector.includes('::')) continue;
        const menu = path !== menus && /\.(?:context-)?menu\b/.test(selector);
        if (!menu && !field.test(selector)) continue;
        rule.each((node) => {
          if (node.type !== 'decl') return;
          const ring = node.prop.startsWith('outline');
          const edge =
            !menu &&
            /^border(?!.*radius)/.test(node.prop) &&
            node.value !== '0';
          assert.ok(
            !ring && !edge,
            `${path}:${node.source?.start?.line} Use the shared field and menu styles in ${base} and ${menus}`
          );
        });
      }
    });
  }
});
