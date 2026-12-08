import { describe, expect, it } from 'vitest';
import { renderErrorPage, renderHomePage, renderResultPage } from './pages.js';

describe('renderHomePage', () => {
  it('links to all 4 scenarios and shows the SIMULATED disclaimer', () => {
    const html = renderHomePage();
    expect(html).toContain('/start?scenario=success');
    expect(html).toContain('/start?scenario=denied');
    expect(html).toContain('/start?scenario=cancelled');
    expect(html).toContain('/start?scenario=token_expired');
    expect(html).toContain('SIMULATED');
    expect(html).toContain('Connect to DigiLocker (Simulated)');
  });

  it('explains the architecture and shows real usage code', () => {
    const html = renderHomePage();
    expect(html).toContain('@lockerstack/server');
    expect(html).toContain('createLockerStackServer');
    expect(html).toContain('useDigiLocker');
  });
});

describe('renderResultPage', () => {
  it('renders the user name and every document doctype', () => {
    const html = renderResultPage(
      { digilockerid: 'sim-dl-1', name: 'Simulated User', dob: '01011990' },
      [
        {
          name: 'PAN Card',
          uri: 'in.gov.pan-PANCR-SIM1234',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'Income Tax Department',
          mime: 'application/pdf',
        },
      ],
    );
    expect(html).toContain('Simulated User');
    expect(html).toContain('PANCR');
  });
});

describe('renderErrorPage', () => {
  it('renders the error code and description when both are given', () => {
    const html = renderErrorPage('access_denied', 'User denied consent');
    expect(html).toContain('access_denied');
    expect(html).toContain('User denied consent');
  });

  it('renders the error code alone when no description is given', () => {
    expect(renderErrorPage('state_mismatch')).toContain('state_mismatch');
  });

  it('escapes HTML in the error and description, since both come from untrusted query params', () => {
    const html = renderErrorPage('<script>alert(1)</script>', '<img src=x onerror=alert(2)>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x');
  });
});

describe('renderResultPage — HTML escaping', () => {
  it('escapes HTML in the user name and document fields', () => {
    const html = renderResultPage(
      { digilockerid: 'sim-dl-1', name: '<script>alert(1)</script>', dob: '01011990' },
      [
        {
          name: '<img src=x onerror=alert(2)>',
          uri: 'u',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'ITD',
          mime: 'application/pdf',
        },
      ],
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x');
  });
});
