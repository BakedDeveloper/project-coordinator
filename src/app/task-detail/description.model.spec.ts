import { missingItems, readDescription } from './description.model';

const TEXT = [
  'COSA: Collegare i 6 report del fornitore.',
  'Due righe di contesto.',
  'FONTE: mail di Marco del 10/12.',
  'DOVE SIAMO: letto il PDF.',
  'COSA MANCA / DA CHIARIRE: i filtri della POST; le credenziali',
  '- l’ambiente di prova',
  'DETTAGLI: Token con GET, dati con POST.',
  'CONTRATTO: firmato il 01/12.',
  '09/12: Ricevuto il PDF.',
  '10/12 12:12: Marco ha girato gli indirizzi.',
  'Seconda riga dello stesso giorno.',
  '10/12: Confronto con la specifica.',
].join('\n');

describe('readDescription', () => {
  it('reads the labels the accounts write', () => {
    const parts = readDescription(TEXT);

    expect(parts).toMatchObject({
      intro: null,
      what: 'Collegare i 6 report del fornitore.\nDue righe di contesto.',
      where: 'letto il PDF.',
      source: 'mail di Marco del 10/12.',
      details: 'Token con GET, dati con POST.',
      others: [{ label: 'CONTRATTO', text: 'firmato il 01/12.' }],
    });
    expect(parts?.missingItems).toEqual([
      'i filtri della POST',
      'le credenziali',
      'l’ambiente di prova',
    ]);
  });

  it('lists the dated lines newest first', () => {
    expect(readDescription(TEXT)?.diary).toEqual([
      {
        when: '10/12 12:12',
        text: 'Marco ha girato gli indirizzi.\nSeconda riga dello stesso giorno.',
      },
      { when: '10/12', text: 'Confronto con la specifica.' },
      { when: '09/12', text: 'Ricevuto il PDF.' },
    ]);
  });

  it('puts January after December', () => {
    const parts = readDescription('03/01: dopo\n28/12: prima');

    expect(parts?.diary.map((d) => d.when)).toEqual(['03/01', '28/12']);
  });

  it('leaves a text without labels as it is', () => {
    expect(readDescription('Solo un testo.\nCOSA: una sola etichetta')).toBeNull();
    expect(readDescription('')).toBeNull();
    expect(readDescription(null)).toBeNull();
  });

  it('keeps short capitals and mixed case as text', () => {
    const parts = readDescription('COSA: fare\nRUP: Marco\nMolto: bene\nDOVE SIAMO: qui');

    expect(parts?.what).toBe('fare\nRUP: Marco\nMolto: bene');
    expect(parts?.others).toEqual([]);
  });
});

describe('missingItems', () => {
  it('splits on lines, numbers, dashes and semicolons', () => {
    expect(missingItems('Mancano:\n1. il link;\n2) il PDF\n- la firma')).toEqual([
      'il link',
      'il PDF',
      'la firma',
    ]);
  });
});
