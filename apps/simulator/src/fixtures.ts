import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

export const FIXTURE_USER: DigiLockerUser = {
  digilockerid: 'sim-dl-1',
  name: 'Simulated User',
  dob: '01011990',
};

export const FIXTURE_ISSUED_DOCUMENTS: IssuedDocument[] = [
  {
    name: 'PAN Card',
    uri: 'in.gov.pan-PANCR-SIM1234',
    doctype: 'PANCR',
    issuerid: 'IN001',
    issuer: 'Income Tax Department',
    mime: 'application/pdf',
  },
];
