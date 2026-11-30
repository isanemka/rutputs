'use client';

import { useState } from 'react';
import { formatKr } from '@/lib/money';

/** RUT-val på bokningssidan: personnummer, delning på två personer och pris med/utan avdrag. */
export function RutFields({ withRut, withoutRut }: { withRut: number; withoutRut: number }) {
  const [useRut, setUseRut] = useState(true);
  const [split, setSplit] = useState(false);
  const [share2, setShare2] = useState(50);

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-3">
        <input type="checkbox" name="useRut" checked={useRut} onChange={(e) => setUseRut(e.target.checked)} className="mt-1 size-5 accent-accent" />
        <span>
          <span className="font-medium text-slate-900">Jag vill använda RUT-avdrag</span>
          <span className="block text-sm text-slate-600">
            Du betalar {formatKr(useRut ? withRut : withoutRut)}
            {useRut ? ` – vi ansöker om resten (${formatKr(withoutRut - withRut)}) hos Skatteverket.` : ' inkl. moms.'}
          </span>
        </span>
      </label>

      {useRut && (
        <div className="space-y-4 rounded-lg bg-slate-50 p-3">
          <div>
            <label htmlFor="pnr1" className="label">
              Ditt personnummer
            </label>
            <input id="pnr1" name="pnr1" required inputMode="numeric" autoComplete="off" placeholder="ÅÅÅÅMMDD-XXXX" className="field" />
            <p className="hint">Behövs för RUT-ansökan. Sparas krypterat och syns bara för Rutputs.</p>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="split" checked={split} onChange={(e) => setSplit(e.target.checked)} className="size-5 accent-accent" />
            Dela avdraget med en person till i hushållet
          </label>
          {split && (
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
              <div>
                <label htmlFor="pnr2" className="label">
                  Personnummer, person 2
                </label>
                <input id="pnr2" name="pnr2" required inputMode="numeric" autoComplete="off" placeholder="ÅÅÅÅMMDD-XXXX" className="field" />
              </div>
              <div>
                <label htmlFor="share2" className="label">
                  Andel person 2
                </label>
                <select id="share2" name="share2" value={share2} onChange={(e) => setShare2(Number(e.target.value))} className="field">
                  {[10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90].map((p) => (
                    <option key={p} value={p}>
                      {p} %
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
