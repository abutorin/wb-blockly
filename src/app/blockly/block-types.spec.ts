import { findMissingBlockTypes } from './block-types';

describe('findMissingBlockTypes', () => {
  it('finds blocks in stacks, next links and inputs', () => {
    const state = {
      blocks: [
        {
          type: 'known_start',
          next: { block: { type: 'missing_next' } },
          inputs: {
            VALUE: { block: { type: 'known_value' } },
          },
        },
      ],
    };

    expect(
      findMissingBlockTypes(state, (type) => type !== 'missing_next'),
    ).toEqual(['missing_next']);
  });

  it('ignores type-like fields outside block definitions', () => {
    const state = {
      blocks: [
        {
          type: 'known',
          fields: { TYPE: { type: 'field_value' } },
          extraState: { type: 'state_value' },
        },
      ],
    };

    expect(findMissingBlockTypes(state, () => true)).toEqual([]);
  });
});
