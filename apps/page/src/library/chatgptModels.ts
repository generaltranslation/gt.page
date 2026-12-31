export type ChatGPTModel = { id: string; name: string; default?: boolean };

export type ModelFamily = 'astra' | 'sol' | 'terra' | 'luna';
type Choice = ChatGPTModel & { family?: ModelFamily };

// Slugs and display names can differ in punctuation. Match a complete
// general-purpose model name so specialist variants don't displace it.
function release({ id, name }: ChatGPTModel) {
  const pattern = /^gpt[- ](\d+)(?:\.(\d+))?[- ](astra|sol|terra|luna)$/i;
  const match = pattern.exec(id) ?? pattern.exec(name.trim());
  if (!match) return;
  return {
    family: match[3]!.toLowerCase() as ModelFamily,
    major: Number(match[1]),
    minor: Number(match[2] ?? 0),
  };
}

// Pick the newest visible release in each family. Preserve OpenAI's order
// among winners, including when multiple aliases name the same release.
export function writingModels(models: readonly ChatGPTModel[]): Choice[] {
  const latest = new Map<
    ModelFamily,
    { model: ChatGPTModel; major: number; minor: number }
  >();
  for (const model of models) {
    const version = release(model);
    if (!version) continue;
    const { family, major, minor } = version;
    const prior = latest.get(family);
    if (
      !prior ||
      major > prior.major ||
      (major === prior.major && minor > prior.minor)
    ) {
      latest.set(family, { model, major, minor });
    }
  }
  // Keep unfamiliar or older catalogs usable without a long model picker.
  if (!latest.size) return models.slice(0, 4);
  return Array.from(latest, ([family, { model }]) => ({ model, family }))
    .sort((a, b) => models.indexOf(a.model) - models.indexOf(b.model))
    .map(({ model, family }) => ({ ...model, family }));
}
