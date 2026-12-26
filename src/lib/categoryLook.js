// How a group of spending looks everywhere: one icon and one colour, by what
// it is called, so Food is the same orange on every screen and in every
// month. Colours are the tokens --k1 to --k8 (design-system/tokens.css), in an
// order checked for colour-blind readers; there are more groups than colours
// a person can tell apart, so the quieter ones are grey and their icon and
// name tell them apart.
const LOOKS = [
  [/food|dining|grocer|restaurant|eat/i, 'food', 'k2'],
  [/transport|car\b|fuel|taxi|travel to work|vehicle/i, 'car', 'k1'],
  [/shop|cloth/i, 'bag', 'k4'],
  [/hous|rent|home|mortgage/i, 'house', 'k7'],
  [/travel|trip|holiday|flight/i, 'plane', 'k3'],
  [/subscri|software|streaming|phone|mobile/i, 'repeat', 'k5'],
  [/family|remit|gift|support/i, 'people', 'k6'],
  [/health|doctor|medic|pharm/i, 'heart', 'k8'],
  [/utilit|electric|water|internet|wifi/i, 'bolt', 'k0'],
  [/insur/i, 'shield', 'k0'],
  [/personal|groom|care|beauty/i, 'spark', 'k0'],
  [/saving|invest/i, 'chart', 'k0'],
];
const OTHER = { icon: 'tag', colour: 'k0' };

export function categoryLook(name) {
  const found = LOOKS.find(([pattern]) => pattern.test(String(name ?? '')));
  return found ? { icon: found[1], colour: found[2] } : OTHER;
}
