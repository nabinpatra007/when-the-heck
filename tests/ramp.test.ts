import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {topics} from '../shared/topics';
import {topicPool} from '../server/src/topics';
import {draw} from '../server/src/engine';
const bank=JSON.parse(readFileSync(process.env.EVENTS_PATH || '.local-data/test-events.json','utf8'));
for(const pack of ['india','world'] as const)for(const topic of topics)
  it('tightens the average span over 200 runs in '+pack+' '+topic,()=>{
    const pool=topicPool(bank,pack,topic);
    const totals=[0,0,0,0,0];
    let seed=42;
    const below=(n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);};
    for(let run=0;run<200;run++){
      const used=new Set<string>();
      for(let round=1;round<=5;round++){
        const hand=draw(pool,used,round,new Set(),below);
        const years=hand.map(c=>c.year);totals[round-1]+=Math.max(...years)-Math.min(...years);
      }
    }
    expect(totals[0]).toBeGreaterThan(totals[4]);
  });
