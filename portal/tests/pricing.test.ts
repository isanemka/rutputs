import { describe, expect, it } from 'vitest';
import { formatKr, parseKronor } from '@/lib/money';
import { bidLevel, customerPrice, defaultPricing, rangeCheck, rangeText, riktprisOre, suggestedMarkupOre } from '@/lib/pricing';

describe('riktpris', () => {
  it('är 100 kr exkl. moms per fönster för fyra sidor', () => {
    expect(riktprisOre({ windowCount: 10, cleaningSides: 'all', hasSprojs: false }, defaultPricing)).toBe(100000);
  });
  it('räknar per sida', () => {
    expect(riktprisOre({ windowCount: 10, cleaningSides: 'outside', hasSprojs: false }, defaultPricing)).toBe(25000);
    expect(riktprisOre({ windowCount: 10, cleaningSides: 'both', hasSprojs: false }, defaultPricing)).toBe(50000);
  });
  it('lägger på spröjsfaktorn', () => {
    expect(riktprisOre({ windowCount: 10, cleaningSides: 'all', hasSprojs: true }, defaultPricing)).toBe(150000);
  });
});

describe('pålägg', () => {
  it('är 150 kr + 10 % av budet', () => {
    expect(suggestedMarkupOre(60000, defaultPricing)).toBe(21000);
    expect(suggestedMarkupOre(150000, defaultPricing)).toBe(30000);
  });
  it('har golv på 200 kr och tak på 500 kr', () => {
    expect(suggestedMarkupOre(30000, defaultPricing)).toBe(20000);
    expect(suggestedMarkupOre(400000, defaultPricing)).toBe(50000);
  });
});

describe('kundpris', () => {
  it('avrundar kundens del uppåt till hela tiotal och låter skillnaden gå till påslaget', () => {
    const p = customerPrice(110000, 30000, defaultPricing);
    expect(p.customerPaysOre).toBe(88000);
    expect(p.totalInclVatOre).toBe(176000);
    expect(p.totalExVatOre).toBe(140800);
    expect(p.vatOre).toBe(35200);
    expect(p.markupOre).toBe(30800);
    expect(p.rutDeductionOre).toBe(88000);
    expect(p.cleanerInvoiceInclVatOre).toBe(137500);
  });
  it('utan avrundning blir det exakt', () => {
    const p = customerPrice(110000, 30000, { roundCustomerPriceToOre: 0 });
    expect(p.customerPaysOre).toBe(87500);
    expect(p.markupOre).toBe(30000);
  });
  it('avrundar inte upp när beloppet redan är jämnt', () => {
    const p = customerPrice(100000, 20000, defaultPricing);
    expect(p.customerPaysOre).toBe(75000);
    expect(p.markupOre).toBe(20000);
  });
  it('utan RUT betalar kunden hela beloppet', () => {
    const p = customerPrice(100000, 20000, defaultPricing, false);
    expect(p.customerPaysOre).toBe(150000);
    expect(p.rutDeductionOre).toBe(0);
  });
});

describe('budnivå', () => {
  it('markerar bud mot riktpriset', () => {
    expect(bidLevel(105000, 100000).level).toBe('good');
    expect(bidLevel(120000, 100000)).toEqual({ level: 'high', deviationPercent: 20 });
    expect(bidLevel(140000, 100000).level).toBe('very_high');
    expect(bidLevel(50000, 100000).level).toBe('low');
  });
});

describe('belopp', () => {
  it('formaterar och tolkar kronor', () => {
    expect(formatKr(123450)).toBe('1 234,50 kr');
    expect(formatKr(120000)).toBe('1 200 kr');
    expect(parseKronor('1 200')).toBe(120000);
    expect(parseKronor('1200,5')).toBe(120050);
    expect(parseKronor('abc')).toBeNull();
  });
});

describe('hemsidans prisintervall', () => {
  it('jämför kundpriset efter RUT med intervallet för bostadstypen', () => {
    expect(rangeCheck(110000, 'house', defaultPricing)).toMatchObject({ status: 'within', diffOre: 0 });
    expect(rangeCheck(250000, 'house', defaultPricing)).toMatchObject({ status: 'above', diffOre: 30100 });
    expect(rangeCheck(44000, 'apartment', defaultPricing)).toMatchObject({ status: 'below', diffOre: 5900 });
    expect(rangeCheck(119900, 'apartment', defaultPricing).status).toBe('within');
  });
  it('beskriver resultatet', () => {
    expect(rangeText(rangeCheck(250000, 'house', defaultPricing), true)).toBe('301\u00a0kr över hemsidans maxpris');
    expect(rangeText(rangeCheck(110000, 'house', defaultPricing))).toBe('Inom hemsidans pris (799\u00a0kr–2\u00a0199\u00a0kr)');
  });
});

describe('hemsidans lägsta pris som golv', () => {
  it('höjer kundpriset till lägsta priset och lägger skillnaden på pålägget', () => {
    // 400 + 200 kr = 600 kr exkl. moms → 375 kr efter RUT, under villans 799 kr
    const p = customerPrice(40000, 20000, defaultPricing, true, 79900);
    expect(p.customerPaysOre).toBe(79900);
    expect(p.totalInclVatOre).toBe(159800);
    expect(p.totalExVatOre).toBe(127840);
    expect(p.markupOre).toBe(87840);
    expect(p.raisedToMinimum).toBe(true);
  });
  it('landar exakt på lägsta priset utan att avrunda förbi det', () => {
    // Samma pålägg igen (t.ex. när offerten skickas om) ger 799 kr, inte 800 kr.
    const p = customerPrice(40000, 87840, defaultPricing, true, 79900);
    expect(p.customerPaysOre).toBe(79900);
    expect(p.raisedToMinimum).toBe(false);
  });
  it('påverkar inte priser över lägsta nivån', () => {
    expect(customerPrice(110000, 30000, defaultPricing, true, 79900).customerPaysOre).toBe(88000);
  });
  it('gäller inte utan RUT', () => {
    expect(customerPrice(40000, 20000, defaultPricing, false, 79900).customerPaysOre).toBe(75000);
  });
});
