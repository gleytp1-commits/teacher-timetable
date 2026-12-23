import React, { useId } from 'react';
import { BookOpen, CodeXml, Dumbbell, Globe2, Music, Palette, HeartPulse, Landmark, Scale, Drama, Hammer, Flower2 } from 'lucide-react';

function subjectGlyph(name: string) {
  if (/วิทยาการคำนวณ|คอมพิวเตอร์|โค้ดดิ้ง|computer|coding/i.test(name)) return CodeXml;
  if (/ประวัติศาสตร์|history/i.test(name)) return Landmark;
  if (/พุทธ|ศาสนา|buddhis/i.test(name)) return Flower2;
  if (/พลเมือง|civic/i.test(name)) return Scale;
  if (/สุขศึกษา|health/i.test(name)) return HeartPulse;
  if (/นาฏศิลป์|นาฏศิลป|dance|drama/i.test(name)) return Drama;
  if (/การงาน|อาชีพ|งานช่าง|career/i.test(name)) return Hammer;
  if (/สังคม|ภูมิศาสตร์|social/i.test(name)) return Globe2;
  if (/ศิลปะ|วาดภาพ/i.test(name)) return Palette;
  if (/พลศึกษา|กีฬา/i.test(name)) return Dumbbell;
  if (/ดนตรี|music/i.test(name)) return Music;
  return BookOpen;
}

export function LessonArt({ subject }: { subject: string }) {
  const id = useId();
  const paint = 'url(#' + id + ')';
  const name = subject.normalize('NFC').replace(/\s+/g, '').replaceAll('ํา','ำ');
  const Glyph = subjectGlyph(name);
  return (
    <svg className="lesson-art" viewBox="0 0 110 84" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="var(--art-light)" />
          <stop offset=".56" stopColor="var(--art-main)" />
          <stop offset="1" stopColor="var(--art-deep)" />
        </linearGradient>
      </defs>
      <path d="M0 31H58M0 39H58M0 47H58M0 55H58M0 63H58M1 31V63M10 31V63M19 31V63M28 31V63M37 31V63M46 31V63M55 31V63"
        fill="none" stroke="white" opacity=".38" strokeWidth=".55"/>
      <ellipse cx="61" cy="75" rx="30" ry="3" fill="var(--art-deep)" opacity=".16"/>
      {/คณิต|math|เรขาคณิต/i.test(name) ? (
        <>
          <path d="M13 23Q16 11 31 10L60 6Q63 5 62 9L61 15L51 16Q44 42 53 35Q49 46 42 42Q37 39 44 17L35 18Q28 49 19 47Q15 46 19 40Q24 34 28 19Q21 19 16 25Q12 27 13 23Z"
            fill={paint} stroke="var(--art-main)" strokeWidth=".8"/>
          <path d="M15 22Q19 13 31 11L61 7" fill="none" stroke="white" opacity=".54"/>
          <path d="M87 16V32M79 24H95M91 52H107" stroke={paint} strokeWidth="6" strokeLinecap="round"/>
          <g fill="var(--art-deep)"><circle cx="99" cy="43" r="3.2"/><circle cx="99" cy="61" r="3.2"/></g>
          <path d="M32 73L60 28L87 73Z" fill={paint} stroke="var(--art-main)" strokeWidth="2" strokeLinejoin="round"/>
          <path d="M32 73L60 28L82 73Z" fill="var(--art-light)" stroke="white" strokeWidth=".8"/>
          <path d="M32 73L60 28L69 46Z" fill="white" opacity=".48"/>
          <path d="M32 73L69 46L82 73Z" fill={paint} opacity=".6"/>
        </>
      ) : /วิทยาศาสตร์|เคมี|ฟิสิกส์|ชีววิทยา|science/i.test(name) ? (
        <>
          <g fill={paint} stroke="white" strokeWidth="1.2">
            <path d="M39 13H60V35L81 66Q84 74 74 74H25Q15 74 19 65L39 35Z"/>
            <rect x="33" y="9" width="33" height="7" rx="3"/>
          </g>
          <path d="M31 52Q43 45 55 51T69 53L79 68Q80 72 74 72H25Q19 72 22 67Z" fill="var(--art-deep)" opacity=".68"/>
          <path d="M44 20V37L28 62" fill="none" stroke="white" strokeWidth="3" opacity=".62" strokeLinecap="round"/>
          <g fill="var(--art-light)" stroke="white"><circle cx="76" cy="28" r="6"/><circle cx="87" cy="12" r="3"/><circle cx="59" cy="62" r="4"/></g>
        </>
      ) : /ภาษาไทย|^ไทย|thai/i.test(name) ? (
        <>
          <path d="M13 24Q34 17 53 28Q76 16 96 24V72Q75 65 53 76Q33 65 13 72Z" fill="var(--art-deep)"/>
          <path d="M15 18Q34 11 53 23V70Q34 60 15 65Z" fill={paint} stroke="white"/>
          <path d="M53 23Q72 11 94 18V65Q75 60 53 70Z" fill="var(--art-light)" stroke="white"/>
          <text x="22" y="53" fill="white" fontSize="35" fontWeight="bold">ก</text>
          <path d="M61 34L84 30M61 43L84 39M61 52L78 49" fill="none" stroke="var(--art-deep)" strokeWidth="3" strokeLinecap="round"/>
          <path d="M75 15V35L80 30L85 35V15Z" fill="var(--art-deep)"/>
        </>
      ) : /อังกฤษ|english/i.test(name) ? (
        <>
          <path d="M15 20Q15 11 25 11H63Q73 11 73 21V44Q73 53 63 53H39L23 64L25 53Q15 53 15 44Z" fill={paint} stroke="white"/>
          <path d="M46 44Q46 36 54 36H90Q98 36 98 44V62Q98 70 90 70L92 79L77 70H54Q46 70 46 62Z" fill="var(--art-deep)" stroke="white"/>
          <g fill="white" fontSize="27" fontWeight="bold"><text x="30" y="42">A</text><text x="62" y="62">B</text></g>
        </>
      ) : Glyph === CodeXml ? (
        <>
          <rect x="14" y="13" width="82" height="55" rx="7" fill={paint} stroke="white"/>
          <rect x="19" y="18" width="72" height="44" rx="3" fill="var(--art-deep)"/>
          <CodeXml x="35" y="20" size="40" stroke="white"/>
          <path d="M14 68H96L106 73Q106 77 99 77H11Q4 77 4 73Z" fill={paint} stroke="white"/>
        </>
      ) : Glyph === Globe2 ? (
        <>
          <circle cx="51" cy="36" r="28" fill={paint}/>
          <Globe2 x="23" y="8" size="56" stroke="white" strokeWidth={1.2}/>
          <path d="M77 11A36 36 0 0 1 25 61M51 72V78M33 78H70" stroke="var(--art-deep)" fill="none" strokeWidth="5" strokeLinecap="round"/>
        </>
      ) : Glyph === Flower2 ? (
        <g fill={paint} stroke="white" strokeWidth="1">
          <circle cx="55" cy="36" r="30" fill="var(--art-light)" opacity=".55"/>
          <path d="M55 69Q20 59 55 13Q90 59 55 69Z"/>
          <path d="M55 69Q18 70 20 28Q48 34 55 69ZM55 69Q92 70 90 28Q62 34 55 69Z"/>
          <path d="M55 69Q18 82 7 49Q33 46 55 69ZM55 69Q92 82 103 49Q77 46 55 69Z"/>
        </g>
      ) : (
        <g transform="translate(21 11) rotate(-9 34 32)">
          <rect width="66" height="60" rx="15" fill={paint} stroke="white"/>
          <Glyph x="11" y="9" size={43} stroke="white" strokeWidth={1.6} />
        </g>
      )}
    </svg>
  );
}
