import { useRef, useState } from 'react';
import type { CSSProperties, DragEvent, ReactNode, RefObject } from 'react';
import {
  Compass,
  EyeOff,
  GripVertical,
  Maximize2,
  Minimize2,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CaseItem,
  CustomModule,
  ModuleRenderSlot,
  ResumeDoc,
  TitledItem,
} from '../types/resume';
import {
  ARCHIVE_MODULE_KEY,
  IDENTITY_MODULE_KEY,
  PHOTO_MODULE_KEY,
  countResumeChars,
  customHasContent,
  expKpisOf,
  getContactList,
  getTwoColumnSlot,
  isShown,
  isTwoColumnTemplate,
  maskEmail,
  maskPhone,
  moveModuleToTwoColumnPosition,
  reorderSingleColumnModule,
  resolveBaseFontWeight,
  resolveLineHeight,
  resolvePalette,
  resolvePhotoAlign,
  resolvePhotoSize,
  resolveSidebarWidth,
  resolveTwoColumnLayout,
  richSegs,
  secTitle,
} from '../utils/resumeLogic';

interface ResumeCanvasProps {
  doc: ResumeDoc;
  activeModule: string;
  showActiveOutline: boolean;
  onClearActiveOutline?: () => void;
  bwPreview: boolean;
  privacyMask: boolean;
  previewScale: number;
  zoomOffset: number;
  fitScale: number;
  pageCount: number;
  fillPct: number;
  pvPageRef: RefObject<HTMLDivElement | null>;
  pvInnerRef: RefObject<HTMLDivElement | null>;
  onSelectModule: (moduleKey: string) => void;
  onMutate?: (updater: (doc: ResumeDoc) => void, recordHistory?: boolean) => void;
  onToggleAutofit: () => void;
  onToggleBwPreview: () => void;
  onTogglePrivacyMask: () => void;
  radarOpen?: boolean;
  competitivenessScore?: number;
  onToggleRadar?: () => void;
  onAdjustZoom: (delta: number) => void;
  onResetZoom: () => void;
}

type CanvasDropTarget =
  | {
      mode: 'two-column';
      side: 'left' | 'right';
      targetKey: string | null;
      position: 'before' | 'after' | 'end';
    }
  | {
      mode: 'single-column';
      targetKey: string | null;
      position: 'before' | 'after' | 'end';
    };

function RichText({ text }: { text: string }) {
  return (
    <>
      {richSegs(text).map((seg, i) =>
        seg.bold ? (
          <strong key={i} className="r-rich-strong">
            {seg.text}
          </strong>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function ResumeCanvas({
  doc,
  activeModule,
  showActiveOutline,
  onClearActiveOutline,
  bwPreview,
  privacyMask,
  previewScale,
  zoomOffset,
  fitScale,
  pageCount,
  fillPct,
  pvPageRef,
  pvInnerRef,
  onSelectModule,
  onMutate,
  onToggleAutofit,
  onToggleBwPreview,
  onTogglePrivacyMask,
  radarOpen,
  competitivenessScore,
  onToggleRadar,
  onAdjustZoom,
  onResetZoom,
}: ResumeCanvasProps) {
  const [activeBasicZone, setActiveBasicZone] = useState<'photo' | 'profile' | 'archive'>('profile');
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<CanvasDropTarget | null>(null);
  const draggingKeyRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);
  const { meta, data } = doc;
  const isDualColumn = isTwoColumnTemplate(meta.template);
  const canDragModules = Boolean(onMutate);
  const isEnDoc = doc.bilingual?.lang === 'en';
  const theme = resolvePalette(meta.theme, meta.customColor);
  const rawContacts = getContactList(data, isEnDoc ? 'en' : 'zh');
  const contacts = privacyMask
    ? rawContacts.map((c) => {
        if (c.key === 'phone') return { ...c, value: maskPhone(c.value) };
        if (c.key === 'email') return { ...c, value: maskEmail(c.value) };
        return c;
      })
    : rawContacts;
  const effectiveScale = Math.max(0.35, Math.min(1.4, previewScale + zoomOffset));
  const showPhoto = !meta.hidePhoto && Boolean(data.basic.photo || meta.showPhotoSlot);
  const isLightSidebar = meta.sidebarStyle !== 'dark';
  const sidebarWidthPct = resolveSidebarWidth(meta.sidebarWidth);
  const photoAlign = resolvePhotoAlign(meta.photoAlign);
  const photoSize = resolvePhotoSize(meta.photoSize);
  const kpiStyleClass = `kpi-${meta.kpiStyle || 'accent'}`;
  const fontStyleClass = `font-${meta.fontStyle || 'sans'}`;
  const sectionStyleClass = `sec-${meta.sectionStyle || 'bar'}`;
  const singleHeaderClass = `hdr-${meta.headerStyle || 'clean'}`;
  const magHeaderClass = `hdr-${meta.headerStyle || 'tinted'}`;
  const bannerHeaderClass = `hdr-${meta.headerStyle || 'banner'}`;

  const cssVars = {
    '--r-primary': theme.primary,
    '--r-accent': theme.accent,
    '--r-soft': theme.soft,
    '--r-line': theme.line,
    '--r-side-bg': theme.sideBg,
    '--r-side-ink': theme.sideInk,
    '--r-side-muted': theme.sideMuted,
    '--r-side-rule': theme.sideRule,
    '--r-side-w': `${sidebarWidthPct}%`,
    '--r-fs': `${meta.fs}px`,
    '--r-fw-base': String(resolveBaseFontWeight(meta.fw)),
    '--r-lh': resolveLineHeight(meta.lh).toFixed(2),
    '--r-pad': `${meta.pad}px`,
  } as CSSProperties;

  const hitClass = (key: string, basicZone?: 'photo' | 'profile' | 'archive') => {
    const isActive =
      showActiveOutline &&
      activeModule === key &&
      (!basicZone || activeBasicZone === basicZone);
    return `r-hit ${isActive ? 'is-active' : ''}`;
  };

  const resetDragState = () => {
    draggingKeyRef.current = null;
    setDraggingKey(null);
    setDropTarget(null);
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  const readSourceDragKey = (e: DragEvent<HTMLElement>): string => {
    return draggingKeyRef.current || e.dataTransfer?.getData('text/plain') || '';
  };

  const computeMidlinePosition = (e: DragEvent<HTMLElement>): 'before' | 'after' => {
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    return e.clientY < midY ? 'before' : 'after';
  };

  const commitTwoColumnDrop = (
    sourceKey: string,
    targetSide: 'left' | 'right',
    targetKey: string | null,
    position: 'before' | 'after' | 'end',
  ) => {
    if (!onMutate || !sourceKey) return;
    if (targetKey && sourceKey === targetKey) return;
    onMutate((d) => {
      const cIds = d.data.custom.map((c) => c.id);
      const current = resolveTwoColumnLayout(d.meta, cIds);
      const destWithoutSource = current[targetSide].filter((k) => k !== sourceKey);
      let insertIdx = destWithoutSource.length;
      if (targetKey && position !== 'end') {
        const idx = destWithoutSource.indexOf(targetKey);
        if (idx !== -1) {
          insertIdx = position === 'before' ? idx : idx + 1;
        }
      }
      d.meta.twoColumnLayout = moveModuleToTwoColumnPosition(
        d.meta,
        sourceKey,
        targetSide,
        insertIdx,
        cIds,
      );
    }, true);
  };

  const commitSingleColumnDrop = (
    sourceKey: string,
    targetKey: string | null,
    position: 'before' | 'after' | 'end',
  ) => {
    if (!onMutate || !sourceKey) return;
    if (targetKey && sourceKey === targetKey) return;
    onMutate((d) => {
      const nextOrder = reorderSingleColumnModule(d.meta.order, sourceKey, targetKey, position);
      if (nextOrder.join('|') !== d.meta.order.join('|')) {
        d.meta.order = nextOrder;
      }
    }, true);
  };

  const buildModuleDragProps = (moduleKey: string, columnSide?: 'left' | 'right') => {
    if (!canDragModules) return {};
    return {
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.stopPropagation();
        draggingKeyRef.current = moduleKey;
        suppressClickRef.current = true;
        setDraggingKey(moduleKey);
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', moduleKey);
        }
      },
      onDragEnd: () => {
        resetDragState();
      },
      onDragOver: (e: DragEvent<HTMLElement>) => {
        const sourceKey = readSourceDragKey(e);
        if (!sourceKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        if (sourceKey === moduleKey) {
          setDropTarget(null);
          return;
        }
        const position = computeMidlinePosition(e);
        if (isDualColumn && columnSide) {
          setDropTarget((prev) =>
            prev?.mode === 'two-column' &&
            prev.side === columnSide &&
            prev.targetKey === moduleKey &&
            prev.position === position
              ? prev
              : { mode: 'two-column', side: columnSide, targetKey: moduleKey, position },
          );
        } else if (!isDualColumn) {
          setDropTarget((prev) =>
            prev?.mode === 'single-column' &&
            prev.targetKey === moduleKey &&
            prev.position === position
              ? prev
              : { mode: 'single-column', targetKey: moduleKey, position },
          );
        }
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        const sourceKey = readSourceDragKey(e);
        const position = computeMidlinePosition(e);
        if (sourceKey && sourceKey !== moduleKey) {
          if (isDualColumn && columnSide) {
            commitTwoColumnDrop(sourceKey, columnSide, moduleKey, position);
          } else if (!isDualColumn) {
            commitSingleColumnDrop(sourceKey, moduleKey, position);
          }
        }
        resetDragState();
      },
    };
  };

  const buildColumnDropProps = (side?: 'left' | 'right') => {
    if (!canDragModules) return {};
    return {
      onDragOver: (e: DragEvent<HTMLElement>) => {
        const sourceKey = readSourceDragKey(e);
        if (!sourceKey) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        if (isDualColumn && side) {
          setDropTarget((prev) =>
            prev?.mode === 'two-column' &&
            prev.side === side &&
            prev.targetKey === null &&
            prev.position === 'end'
              ? prev
              : { mode: 'two-column', side, targetKey: null, position: 'end' },
          );
        } else if (!isDualColumn) {
          setDropTarget((prev) =>
            prev?.mode === 'single-column' && prev.targetKey === null && prev.position === 'end'
              ? prev
              : { mode: 'single-column', targetKey: null, position: 'end' },
          );
        }
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        const sourceKey = readSourceDragKey(e);
        if (sourceKey) {
          if (isDualColumn && side) {
            commitTwoColumnDrop(sourceKey, side, null, 'end');
          } else if (!isDualColumn) {
            commitSingleColumnDrop(sourceKey, null, 'end');
          }
        }
        resetDragState();
      },
    };
  };

  const renderModuleDragChrome = (moduleKey: string, columnSide?: 'left' | 'right') => {
    const isDropBefore =
      dropTarget &&
      dropTarget.targetKey === moduleKey &&
      dropTarget.position === 'before' &&
      (dropTarget.mode === 'single-column' || dropTarget.side === columnSide);
    const isDropAfter =
      dropTarget &&
      dropTarget.targetKey === moduleKey &&
      dropTarget.position === 'after' &&
      (dropTarget.mode === 'single-column' || dropTarget.side === columnSide);

    return (
      <>
        {canDragModules && (
          <span
            data-testid={`drag-handle-${moduleKey}`}
            className="r-drag-handle no-print"
            title="拖动调整模块位置"
            aria-label="拖动调整模块位置"
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}
        {isDropBefore && (
          <div
            data-testid={`drop-line-before-${moduleKey}`}
            className="r-drop-line is-top no-print"
            aria-hidden="true"
          />
        )}
        {isDropAfter && (
          <div
            data-testid={`drop-line-after-${moduleKey}`}
            className="r-drop-line is-bottom no-print"
            aria-hidden="true"
          />
        )}
      </>
    );
  };

  const renderColumnEndDropLine = (side?: 'left' | 'right') => {
    const active =
      dropTarget &&
      dropTarget.targetKey === null &&
      dropTarget.position === 'end' &&
      ((isDualColumn && dropTarget.mode === 'two-column' && dropTarget.side === side) ||
        (!isDualColumn && dropTarget.mode === 'single-column'));
    if (!active) return null;
    return <div className="r-drop-line-end no-print" aria-hidden="true" />;
  };

  const safeSelect = (moduleKey: string, basicZone?: 'photo' | 'profile' | 'archive') => {
    if (suppressClickRef.current) return;
    if (basicZone) setActiveBasicZone(basicZone);
    onSelectModule(moduleKey);
  };

  const renderPhoto = () => {
    if (!showPhoto) return null;
    return (
      <div className={`r-photo-frame photo-${photoSize}`} aria-label="证件照区域">
        {data.basic.photo ? (
          <img src={data.basic.photo} alt={`${data.basic.name || '候选人'}证件照`} />
        ) : (
          <span>证件照</span>
        )}
      </div>
    );
  };

  const renderContactsRow = () => {
    if (!contacts.length) return null;
    return (
      <div className="r-meta-grid">
        {contacts.map((c, idx) => {
          const isWide = c.value.length > 18;
          return (
            <span key={c.key} className={`r-meta-item ${isWide ? 'is-wide' : ''}`}>
              <span className="r-meta-label">{c.label}</span>
              <span className="r-meta-val tabular-nums">{c.value}</span>
              {idx < contacts.length - 1 && (
                <span className="r-meta-sep ml-2" aria-hidden="true">
                  |
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  const renderCustomBody = (cm: CustomModule, slot: ModuleRenderSlot, inSideChrome = false) => {
    const useSideList = inSideChrome || slot === 'sidebar';
    if (cm.kind === 'tags') {
      const list = (cm.items as string[]).filter((s) => s?.trim());
      return (
        <div className={inSideChrome ? 'r-side-tags' : 'r-inline-tags'}>
          {list.map((tag, idx) => (
            <span key={idx} className={inSideChrome ? 'r-side-tag' : 'r-tag-chip'}>
              {tag}
            </span>
          ))}
        </div>
      );
    }
    if (cm.kind === 'bullets') {
      const list = (cm.items as string[]).filter((s) => s?.trim());
      if (inSideChrome) {
        return (
          <ul className="r-bullets r-side-bullets">
            {list.map((b, idx) => (
              <li key={idx}>
                <RichText text={b} />
              </li>
            ))}
          </ul>
        );
      }
      return (
        <ul className="r-bullets">
          {list.map((b, idx) => (
            <li key={idx}>
              <RichText text={b} />
            </li>
          ))}
        </ul>
      );
    }
    if (cm.kind === 'titled') {
      const list = (cm.items as TitledItem[]).filter((it) => it?.title?.trim() || it?.body?.trim());
      return (
        <div className={useSideList ? 'r-side-list' : 'r-eval-list'}>
          {list.map((it, idx) => (
            <div key={idx} className={inSideChrome ? 'r-side-eval-item' : 'r-eval-item'}>
              <strong className={inSideChrome ? 'r-side-sub-title' : ''}>{it.title}</strong>
              {it.title && it.body ? '：' : ''}
              <span className={inSideChrome ? 'r-side-sub-body' : ''}>{it.body}</span>
            </div>
          ))}
        </div>
      );
    }
    if (cm.kind === 'cases') {
      const list = (cm.items as CaseItem[]).filter(
        (it) => it?.title?.trim() || it?.bg?.trim() || it?.action?.trim() || it?.result?.trim(),
      );
      return (
        <div>
          {list.map((c, idx) => (
            <div key={idx} className={`r-case-card ${inSideChrome ? 'r-side-case-card' : ''}`}>
              {c.title && <div className="r-case-title font-semibold">{c.title}</div>}
              {c.bg && (
                <div className="r-case-line mt-0.5">
                  {isEnDoc ? 'Context: ' : '背景：'}
                  {c.bg}
                </div>
              )}
              {c.action && (
                <div className="r-case-line mt-0.5">
                  {isEnDoc ? 'Action: ' : '行动：'}
                  {c.action}
                </div>
              )}
              {c.result && (
                <div className="r-case-result font-medium mt-0.5">
                  {isEnDoc ? 'Result: ' : '结果：'}
                  {c.result}
                </div>
              )}
              {c.evidence && (
                <div className="r-case-meta text-[0.9em] mt-0.5">
                  {isEnDoc ? 'Evidence: ' : '佐证：'}
                  {c.evidence}
                </div>
              )}
            </div>
          ))}
        </div>
      );
    }
    const paragraphs = (cm.items as string[]).filter((s) => s?.trim());
    return (
      <div className="space-y-1">
        {paragraphs.map((p, idx) => (
          <p key={idx} className={inSideChrome ? 'r-side-sub-body' : 'text-slate-700'}>
            {p}
          </p>
        ))}
      </div>
    );
  };

  const renderSection = (
    key: string,
    slot: ModuleRenderSlot,
    inSideChrome = false,
    columnSide?: 'left' | 'right',
  ) => {
    const isSidebarSlot = slot === 'sidebar';
    const slotClass = isSidebarSlot ? 'r-slot-sidebar' : 'r-slot-main';
    const dragStateClass = draggingKey === key ? 'is-dragging' : '';
    const dragProps = buildModuleDragProps(key, columnSide);

    if (key === PHOTO_MODULE_KEY) {
      if (!showPhoto) return null;
      if (inSideChrome) {
        return (
          <div
            key={PHOTO_MODULE_KEY}
            data-testid="module-photo-block"
            data-module={PHOTO_MODULE_KEY}
            data-slot={slot}
            data-photo-align={photoAlign}
            className={`r-side-photo-module ${photoAlign === 'left' ? 'is-left' : 'is-centered'} ${slotClass} ${dragStateClass} ${hitClass('basic', 'photo')}`}
            onClick={() => safeSelect('basic', 'photo')}
            {...dragProps}
          >
            {renderModuleDragChrome(PHOTO_MODULE_KEY, columnSide)}
            <span className="r-hit-tip">点击编辑证件照</span>
            <div className="r-side-photo-wrap">{renderPhoto()}</div>
          </div>
        );
      }
      return (
        <div
          key={PHOTO_MODULE_KEY}
          data-testid="module-photo-block"
          data-module={PHOTO_MODULE_KEY}
          data-slot={slot}
          data-photo-align={photoAlign}
          className={`r-main-photo-module ${photoAlign === 'left' ? 'is-left' : 'is-centered'} ${slotClass} ${dragStateClass} ${hitClass('basic', 'photo')}`}
          onClick={() => safeSelect('basic', 'photo')}
          {...dragProps}
        >
          {renderModuleDragChrome(PHOTO_MODULE_KEY, columnSide)}
          <span className="r-hit-tip">点击编辑证件照</span>
          {renderPhoto()}
        </div>
      );
    }

    if (key === IDENTITY_MODULE_KEY) {
      if (inSideChrome) {
        return (
          <div
            key={IDENTITY_MODULE_KEY}
            data-testid="sidebar-profile-block"
            data-module={IDENTITY_MODULE_KEY}
            data-slot={slot}
            data-photo-align={photoAlign}
            className={`r-side-identity-module ${photoAlign === 'left' ? 'is-left' : 'is-centered'} ${slotClass} ${dragStateClass} ${hitClass('basic', 'profile')}`}
            onClick={() => safeSelect('basic', 'profile')}
            {...dragProps}
          >
            {renderModuleDragChrome(IDENTITY_MODULE_KEY, columnSide)}
            <span className="r-hit-tip">点击编辑姓名与标语</span>
            <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
            {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
          </div>
        );
      }
      return (
        <header
          key={IDENTITY_MODULE_KEY}
          data-testid="main-identity-block"
          data-module={IDENTITY_MODULE_KEY}
          data-slot={slot}
          className={`r-main-identity-module ${slotClass} ${dragStateClass} ${hitClass('basic', 'profile')}`}
          onClick={() => safeSelect('basic', 'profile')}
          {...dragProps}
        >
          {renderModuleDragChrome(IDENTITY_MODULE_KEY, columnSide)}
          <span className="r-hit-tip">点击编辑姓名与标语</span>
          <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
          {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
        </header>
      );
    }

    if (key === ARCHIVE_MODULE_KEY) {
      if (!contacts.length) return null;
      if (inSideChrome) {
        return (
          <div
            key={ARCHIVE_MODULE_KEY}
            data-testid="sidebar-archive-block"
            data-module={ARCHIVE_MODULE_KEY}
            data-slot={slot}
            className={`r-side-sec ${slotClass} ${dragStateClass} ${hitClass('basic', 'archive')}`}
            onClick={() => safeSelect('basic', 'archive')}
            {...dragProps}
          >
            {renderModuleDragChrome(ARCHIVE_MODULE_KEY, columnSide)}
            <span className="r-hit-tip">点击编辑基础档案</span>
            <div className="r-side-title">{isEnDoc ? 'Contact' : '基础档案'}</div>
            <div className="r-side-kv">
              {contacts.map((c) => {
                const hasCjk = /[\u4e00-\u9fa5]/.test(c.label);
                const isLongLabel = hasCjk ? c.label.length > 3 : c.label.length > 6;
                return (
                  <div
                    key={c.key}
                    className={`r-side-row ${isLongLabel ? 'is-long-label' : ''}`}
                  >
                    <span className="r-side-k">{c.label}</span>
                    <span className="r-side-v tabular-nums">{c.value}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }
      return (
        <section
          key={ARCHIVE_MODULE_KEY}
          data-testid="sidebar-archive-block"
          data-module={ARCHIVE_MODULE_KEY}
          data-slot={slot}
          className={`r-sec ${slotClass} ${dragStateClass} ${hitClass('basic', 'archive')}`}
          onClick={() => safeSelect('basic', 'archive')}
          {...dragProps}
        >
          {renderModuleDragChrome(ARCHIVE_MODULE_KEY, columnSide)}
          <span className="r-hit-tip">点击编辑基础档案</span>
          <div className="r-sec-head">
            <span className="r-sec-bar" />
            <h2 className="r-sec-title">{isEnDoc ? 'Contact' : '基础档案'}</h2>
          </div>
          {renderContactsRow()}
        </section>
      );
    }

    if (!isShown(meta, key)) return null;

    const wrapSection = (
      sectionKey: string,
      title: string,
      body: ReactNode,
      selectKey = sectionKey,
    ) => {
      if (inSideChrome) {
        return (
          <div
            key={sectionKey}
            data-module={sectionKey}
            data-slot={slot}
            className={`r-side-sec ${slotClass} ${dragStateClass} ${hitClass(selectKey)}`}
            onClick={() => safeSelect(selectKey)}
            {...dragProps}
          >
            {renderModuleDragChrome(sectionKey, columnSide)}
            <span className="r-hit-tip">点击编辑</span>
            <div className="r-side-title">{title}</div>
            {body}
          </div>
        );
      }
      return (
        <section
          key={sectionKey}
          data-module={sectionKey}
          data-slot={slot}
          className={`r-sec ${slotClass} ${dragStateClass} ${hitClass(selectKey)}`}
          onClick={() => safeSelect(selectKey)}
          {...dragProps}
        >
          {renderModuleDragChrome(sectionKey, columnSide)}
          <span className="r-hit-tip">点击编辑</span>
          <div className="r-sec-head">
            <span className="r-sec-bar" />
            <h2 className="r-sec-title">{title}</h2>
          </div>
          {body}
        </section>
      );
    };

    if (key === 'intent') {
      const items = [
        { k: isEnDoc ? 'Target Role' : '目标岗位', v: data.intent.position },
        { k: isEnDoc ? 'Location' : '意向城市', v: data.intent.city },
        { k: isEnDoc ? 'Expected Comp' : '期望薪资', v: data.intent.salary },
        { k: isEnDoc ? 'Availability' : '到岗时间', v: data.intent.availability },
      ].filter((x) => x.v.trim());
      if (!items.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'intent'),
        inSideChrome ? (
          <div className="r-side-kv">
            {items.map((it) => (
              <div key={it.k} className="r-side-row is-long-label">
                <span className="r-side-k">{it.k}</span>
                <span className="r-side-v">{it.v}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className={`r-intent-grid ${isSidebarSlot ? 'is-stacked' : ''}`}>
            {items.map((it) => (
              <div key={it.k} className="r-intent-item">
                <span className="r-intent-k">{isEnDoc ? `${it.k}: ` : `${it.k}：`}</span>
                <span className="r-intent-v">{it.v}</span>
              </div>
            ))}
          </div>
        ),
      );
    }

    if (key === 'experience') {
      if (!data.experience.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'experience'),
        <div className="r-exp-list">
          {data.experience.map((exp) => {
            const kpis = expKpisOf(exp.kpis);
            return (
              <article key={exp.id} className="r-exp-item">
                <div className="r-exp-top">
                  <div className="min-w-0 r-exp-title-group">
                    <span className="r-exp-company">{exp.company || '未填写公司名称'}</span>
                    {exp.role && <span className="r-exp-role">{exp.role}</span>}
                  </div>
                  {exp.period && <span className="r-exp-period">{exp.period}</span>}
                </div>
                {exp.subtitle && <div className="r-exp-sub">{exp.subtitle}</div>}
                {kpis.length > 0 && (
                  <div className={`r-kpi-strip ${kpiStyleClass}`}>
                    {kpis.map((k, idx) => (
                      <div key={idx} className="r-kpi-cell">
                        <span className="r-kpi-num">{k.num}</span>
                        <span className="r-kpi-lbl">{k.label}</span>
                      </div>
                    ))}
                  </div>
                )}
                {exp.bullets.filter((b) => b.trim()).length > 0 && (
                  <ul className={`r-bullets ${inSideChrome ? 'r-side-bullets' : ''}`}>
                    {exp.bullets
                      .filter((b) => b.trim())
                      .map((b, idx) => (
                        <li key={idx}>
                          <RichText text={b} />
                        </li>
                      ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>,
      );
    }

    if (key === 'skills') {
      if (!data.skills.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'skills'),
        inSideChrome ? (
          <div className="space-y-2 text-[0.9em]">
            {data.skills.map((sk) => (
              <div key={sk.id}>
                <div className="font-semibold r-side-sub-title">{sk.cat}</div>
                <div className="r-side-sub-body leading-snug mt-0.5">{sk.items}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="r-skill-list">
            {data.skills.map((sk) => (
              <div key={sk.id} className="r-skill-row">
                <span className="r-skill-cat">{sk.cat}</span>
                <span className="r-skill-items">{sk.items}</span>
              </div>
            ))}
          </div>
        ),
      );
    }

    if (key === 'education') {
      if (!data.education.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'education'),
        inSideChrome ? (
          <div className="space-y-2">
            {data.education.map((edu) => (
              <div key={edu.id} className="text-[0.92em]">
                <div className="font-semibold r-side-sub-title">{edu.school}</div>
                <div className="r-side-sub-body">
                  {[edu.major, edu.degree].filter(Boolean).join(' · ')}
                </div>
                {edu.period && (
                  <div className="font-mono text-[0.86em] r-side-sub-meta tabular-nums">
                    {edu.period}
                  </div>
                )}
                {edu.desc && <div className="r-side-sub-body mt-0.5 text-[0.92em]">{edu.desc}</div>}
              </div>
            ))}
          </div>
        ) : (
          <div className="r-edu-list">
            {data.education.map((edu) => (
              <div key={edu.id} className="r-edu-item">
                <div className="r-edu-top">
                  <div className="min-w-0">
                    <span className="r-edu-school">{edu.school}</span>
                    <span className="r-edu-meta">
                      {[edu.major, edu.degree].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {edu.period && <span className="r-exp-period">{edu.period}</span>}
                </div>
                {edu.desc && <div className="r-edu-desc">{edu.desc}</div>}
              </div>
            ))}
          </div>
        ),
      );
    }

    if (key === 'certs') {
      const certs = data.certs.filter((c) => c.trim());
      if (!certs.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'certs'),
        inSideChrome ? (
          <div className="r-side-list">
            {certs.map((c, idx) => (
              <div key={idx}>• {c}</div>
            ))}
          </div>
        ) : (
          <div className={`flex flex-wrap gap-x-4 gap-y-1 text-slate-700 ${isSidebarSlot ? 'flex-col gap-y-1' : ''}`}>
            {certs.map((c, idx) => (
              <span key={idx}>• {c}</span>
            ))}
          </div>
        ),
      );
    }

    if (key === 'tags') {
      const tags = data.tags.filter((t) => t.trim());
      if (!tags.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'tags'),
        inSideChrome ? (
          <div className="r-side-tags">
            {tags.map((t, idx) => (
              <span key={idx} className="r-side-tag">
                {t}
              </span>
            ))}
          </div>
        ) : (
          <div className="r-inline-tags">
            {tags.map((t, idx) => (
              <span key={idx} className="r-tag-chip">
                {t}
              </span>
            ))}
          </div>
        ),
      );
    }

    if (key === 'evals') {
      if (!data.evals.length) return null;
      return wrapSection(
        key,
        secTitle(meta, 'evals'),
        inSideChrome ? (
          <div className="r-side-list">
            {data.evals.map((ev, idx) => (
              <div key={ev.id || idx} className="r-side-eval-item">
                {ev.title && <strong className="r-side-sub-title">{ev.title}：</strong>}
                <span className="r-side-sub-body">{ev.body}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="r-eval-list">
            {data.evals.map((ev, idx) => (
              <div key={ev.id || idx} className="r-eval-item">
                {ev.title && <strong>{ev.title}：</strong>}
                <span>{ev.body}</span>
              </div>
            ))}
          </div>
        ),
      );
    }

    if (key.startsWith('custom:')) {
      const cid = key.slice(7);
      const cm = data.custom.find((c) => c.id === cid);
      if (!cm || !cm.show || !customHasContent(cm)) return null;
      return wrapSection(
        key,
        cm.title,
        renderCustomBody(cm, slot, inSideChrome),
        key,
      );
    }

    return null;
  };

  const renderMainSection = (key: string) => renderSection(key, 'main', false);

  const renderEmptyColumnDropzone = (side: 'left' | 'right', label: string) => {
    const isOver =
      dropTarget?.mode === 'two-column' &&
      dropTarget.side === side &&
      dropTarget.targetKey === null;
    return (
      <div
        data-testid={`two-col-${side}-dropzone`}
        className={`r-empty-col-dropzone no-print ${isOver ? 'is-over' : ''}`}
        {...buildColumnDropProps(side)}
      >
        <span>{label}</span>
      </div>
    );
  };

  const renderTemplate = () => {
    // 1. SINGLE-COLUMN, 3. TIMELINE, 4. CARD-GRID (Top header + full-width body with distinct visual CSS)
    if (
      meta.template === 'single-column' ||
      meta.template === 'timeline' ||
      meta.template === 'card-grid'
    ) {
      return (
        <div className={`tpl-${meta.template}`}>
          <header
            className={`r-top-header ${singleHeaderClass} ${hitClass('basic')}`}
            onClick={() => safeSelect('basic')}
          >
            <span className="r-hit-tip">点击编辑基本信息</span>
            <div className="r-header-main">
              <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
              {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
              {renderContactsRow()}
            </div>
            {renderPhoto()}
          </header>
          <div data-testid="single-col-body" {...buildColumnDropProps()}>
            {meta.order.map((key) => renderMainSection(key))}
            {renderColumnEndDropLine()}
          </div>
        </div>
      );
    }

    // 2. CENTERED CLASSIC (Academic / Gov / Finance / Legal)
    if (meta.template === 'centered-classic') {
      return (
        <div className="tpl-centered-classic">
          <header
            className={`r-center-header ${singleHeaderClass} ${hitClass('basic')}`}
            onClick={() => safeSelect('basic')}
          >
            <span className="r-hit-tip">点击编辑基本信息</span>
            <div className="r-header-main">
              <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
              {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
              {renderContactsRow()}
            </div>
            {renderPhoto()}
          </header>
          <div data-testid="single-col-body" {...buildColumnDropProps()}>
            {meta.order.map((key) => renderMainSection(key))}
            {renderColumnEndDropLine()}
          </div>
        </div>
      );
    }

    const customIds = data.custom.map((c) => c.id);
    const twoColLayout = resolveTwoColumnLayout(meta, customIds);

    // 5 & 6. TWO-COLUMN CLASSIC & REVERSE
    if (meta.template === 'two-column' || meta.template === 'two-column-reverse') {
      const isReverse = meta.template === 'two-column-reverse';
      const leftSlot = getTwoColumnSlot(meta.template, 'left');
      const rightSlot = getTwoColumnSlot(meta.template, 'right');

      const leftNodes = twoColLayout.left
        .map((k) => renderSection(k, leftSlot, !isReverse, 'left'))
        .filter(Boolean);
      const rightNodes = twoColLayout.right
        .map((k) => renderSection(k, rightSlot, isReverse, 'right'))
        .filter(Boolean);

      const isLeftEmpty = leftNodes.length === 0;
      const showLeftDropPlaceholder = isLeftEmpty && Boolean(draggingKey);
      const effectiveLeftHidden = isLeftEmpty && !showLeftDropPlaceholder;

      if (!isReverse) {
        // two-column: Left = sidebar, Right = main
        return (
          <div
            className={`tpl-two-column ${effectiveLeftHidden ? 'is-left-empty' : ''}`}
            data-left-empty={isLeftEmpty ? '1' : '0'}
          >
            {!effectiveLeftHidden && (
              <aside
                data-testid="two-col-left-pane"
                className={`r-side ${isLightSidebar ? 'is-light' : ''}`}
                {...buildColumnDropProps('left')}
              >
                {showLeftDropPlaceholder
                  ? renderEmptyColumnDropzone('left', '松开以放入左栏')
                  : leftNodes}
                {!showLeftDropPlaceholder && renderColumnEndDropLine('left')}
              </aside>
            )}
            <main
              className="r-main"
              data-testid="two-col-right-pane"
              {...buildColumnDropProps('right')}
            >
              {rightNodes.length > 0
                ? rightNodes
                : draggingKey
                  ? renderEmptyColumnDropzone('right', '松开以放入右栏')
                  : null}
              {rightNodes.length > 0 && renderColumnEndDropLine('right')}
            </main>
          </div>
        );
      }

      // two-column-reverse: Left = main, Right = sidebar
      return (
        <div
          className={`tpl-two-column-reverse ${effectiveLeftHidden ? 'is-left-empty' : ''}`}
          data-left-empty={isLeftEmpty ? '1' : '0'}
        >
          {!effectiveLeftHidden && (
            <main
              className="r-main"
              data-testid="two-col-left-pane"
              {...buildColumnDropProps('left')}
            >
              {showLeftDropPlaceholder
                ? renderEmptyColumnDropzone('left', '松开以放入左栏')
                : leftNodes}
              {!showLeftDropPlaceholder && renderColumnEndDropLine('left')}
            </main>
          )}
          <aside
            data-testid="two-col-right-pane"
            className={`r-side ${isLightSidebar ? 'is-light' : ''}`}
            {...buildColumnDropProps('right')}
          >
            {rightNodes.length > 0
              ? rightNodes
              : draggingKey
                ? renderEmptyColumnDropzone('right', '松开以放入右栏')
                : null}
            {rightNodes.length > 0 && renderColumnEndDropLine('right')}
          </aside>
        </div>
      );
    }

    // 7. MAGAZINE EDITORIAL SPLIT
    if (meta.template === 'magazine') {
      const leftNodes = twoColLayout.left
        .map((k) => renderSection(k, getTwoColumnSlot('magazine', 'left'), false, 'left'))
        .filter(Boolean);
      const rightNodes = twoColLayout.right
        .map((k) => renderSection(k, getTwoColumnSlot('magazine', 'right'), false, 'right'))
        .filter(Boolean);
      const isLeftEmpty = leftNodes.length === 0;
      const showLeftDropPlaceholder = isLeftEmpty && Boolean(draggingKey);
      const effectiveLeftHidden = isLeftEmpty && !showLeftDropPlaceholder;

      return (
        <div className="tpl-magazine" data-left-empty={isLeftEmpty ? '1' : '0'}>
          <header
            className={`r-mag-header ${magHeaderClass} ${hitClass('basic')}`}
            onClick={() => safeSelect('basic')}
          >
            <span className="r-hit-tip">点击编辑基本信息</span>
            <div className="min-w-0 flex-1">
              <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
              {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
              {renderContactsRow()}
            </div>
            {renderPhoto()}
          </header>

          <div className={`r-mag-body ${effectiveLeftHidden ? 'is-left-empty' : ''}`}>
            {!effectiveLeftHidden && (
              <div
                className="min-w-0"
                data-testid="two-col-left-pane"
                {...buildColumnDropProps('left')}
              >
                {showLeftDropPlaceholder
                  ? renderEmptyColumnDropzone('left', '松开以放入左栏')
                  : leftNodes}
                {!showLeftDropPlaceholder && renderColumnEndDropLine('left')}
              </div>
            )}
            <div
              className={`min-w-0 ${effectiveLeftHidden ? '' : 'r-mag-side'}`}
              data-testid="two-col-right-pane"
              {...buildColumnDropProps('right')}
            >
              {rightNodes.length > 0
                ? rightNodes
                : draggingKey
                  ? renderEmptyColumnDropzone('right', '松开以放入右栏')
                  : null}
              {rightNodes.length > 0 && renderColumnEndDropLine('right')}
            </div>
          </div>
        </div>
      );
    }

    // 8. TOP BANNER SPLIT (Full-width Hero Banner + Left Info Column + Right Main Column)
    const leftNodes = twoColLayout.left
      .map((k) => renderSection(k, getTwoColumnSlot('top-banner-split', 'left'), false, 'left'))
      .filter(Boolean);
    const rightNodes = twoColLayout.right
      .map((k) => renderSection(k, getTwoColumnSlot('top-banner-split', 'right'), false, 'right'))
      .filter(Boolean);
    const isLeftEmpty = leftNodes.length === 0;
    const showLeftDropPlaceholder = isLeftEmpty && Boolean(draggingKey);
    const effectiveLeftHidden = isLeftEmpty && !showLeftDropPlaceholder;

    return (
      <div className="tpl-top-banner-split" data-left-empty={isLeftEmpty ? '1' : '0'}>
        <header
          className={`r-hero-banner ${bannerHeaderClass} ${hitClass('basic')}`}
          onClick={() => safeSelect('basic')}
        >
          <span className="r-hit-tip">点击编辑基本信息</span>
          <div className="min-w-0 flex-1">
            <h1 className="r-name">{data.basic.name || '请输入姓名'}</h1>
            {data.basic.headline && <p className="r-headline">{data.basic.headline}</p>}
            {renderContactsRow()}
          </div>
          {renderPhoto()}
        </header>
        <div className={`r-banner-body ${effectiveLeftHidden ? 'is-left-empty' : ''}`}>
          {!effectiveLeftHidden && (
            <aside
              className="r-banner-side"
              data-testid="two-col-left-pane"
              {...buildColumnDropProps('left')}
            >
              {showLeftDropPlaceholder
                ? renderEmptyColumnDropzone('left', '松开以放入左栏')
                : leftNodes}
              {!showLeftDropPlaceholder && renderColumnEndDropLine('left')}
            </aside>
          )}
          <main
            className="r-banner-main"
            data-testid="two-col-right-pane"
            {...buildColumnDropProps('right')}
          >
            {rightNodes.length > 0
              ? rightNodes
              : draggingKey
                ? renderEmptyColumnDropzone('right', '松开以放入右栏')
                : null}
            {rightNodes.length > 0 && renderColumnEndDropLine('right')}
          </main>
        </div>
      </div>
    );
  };

  const effectivePages = !meta.autofit && pageCount > 1 ? pageCount : 1;
  const scaledWidth = Math.round(794 * effectiveScale);
  const scaledHeight = Math.round(1123 * effectivePages * effectiveScale);

  return (
    <div className="print-canvas-host flex min-w-0 flex-1 flex-col overflow-hidden bg-[#e8edf3]">
      <div
        className="print-scroll-area flex-1 overflow-auto px-4 py-6 sm:px-8 sm:py-7 studio-scroll"
        onClick={(e) => {
          if (!onClearActiveOutline) return;
          const target = e.target as HTMLElement | null;
          if (!target?.closest('.r-hit')) {
            onClearActiveOutline();
          }
        }}
      >
        <div className="mx-auto flex flex-col items-center">
          <div
            className="print-scale-box relative transition-transform duration-150"
            style={{ width: `${scaledWidth}px`, minHeight: `${scaledHeight}px` }}
          >
            <div
              ref={pvPageRef}
              data-testid="resume-a4-page"
              data-template={meta.template}
              data-font={meta.fontStyle || 'sans'}
              data-header={meta.headerStyle || 'clean'}
              data-section-style={meta.sectionStyle || 'bar'}
              data-sidebar-width={sidebarWidthPct}
              data-photo-align={photoAlign}
              data-photo-hidden={meta.hidePhoto ? '1' : '0'}
              data-bw={bwPreview ? '1' : '0'}
              className={`a4-paper ${fontStyleClass} ${sectionStyleClass} ${bwPreview ? 'bw-preview' : ''} ${meta.printSafe !== false ? 'print-safe-on' : ''}`}
              style={{
                ...cssVars,
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left',
              }}
            >
              <div
                ref={pvInnerRef}
                className="a4-inner"
                style={
                  meta.autofit && fitScale < 0.999
                    ? {
                        transform: `scale(${fitScale})`,
                        width: `${(100 / fitScale).toFixed(3)}%`,
                        minHeight: `${Math.ceil(1123 / fitScale)}px`,
                      }
                    : undefined
                }
              >
                {renderTemplate()}
              </div>
              {!meta.autofit &&
                pageCount > 1 &&
                Array.from({ length: pageCount - 1 }, (_, idx) => {
                  const breakIdx = idx + 1;
                  return (
                    <div
                      key={breakIdx}
                      data-testid="a4-page-break-guide"
                      className="no-print a4-page-break-line"
                      style={{ top: `${breakIdx * 1123}px` }}
                      aria-hidden="true"
                    >
                      <span className="a4-page-break-badge">
                        第 {breakIdx} / {pageCount} 页 A4 分页线（打印时自动避开断行）
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Non-Overlapping Bottom Canvas Control Strip */}
      <div className="no-print flex h-10 shrink-0 items-center justify-between gap-2 border-t border-slate-200/90 bg-white/95 px-3 sm:px-4 text-xs text-slate-600">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={onToggleAutofit}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              meta.autofit
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {meta.autofit ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span>{meta.autofit ? '自动压一页：开' : '自动压一页：关'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleBwPreview}
            title="模拟黑白激光打印机灰度效果，提前排查重色块糊字风险"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              bwPreview
                ? 'bg-slate-800 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">黑白预览</span>
          </button>

          <button
            type="button"
            onClick={onTogglePrivacyMask}
            title="截图分享或发给朋友/AI 审查时隐藏真实手机号与邮箱"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              privacyMask
                ? 'bg-amber-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span className="hidden md:inline">隐私脱敏</span>
          </button>

          {onToggleRadar && (
            <button
              type="button"
              onClick={onToggleRadar}
              aria-label="切换简历竞争力雷达图"
              aria-pressed={Boolean(radarOpen)}
              title="展开或收起右侧「简历竞争力雷达图」四维打分面板"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                radarOpen
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-blue-200 bg-blue-50/80 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">竞争力雷达</span>
              {typeof competitivenessScore === 'number' && (
                <span className="font-mono text-[10.5px] tabular-nums">
                  {competitivenessScore}分
                </span>
              )}
            </button>
          )}

          <span
            title="A4 单页内容饱满度与字数参考：80%-100% 且 450-900 字阅读体验最佳"
            className={`hidden lg:inline font-mono tabular-nums text-[11px] whitespace-nowrap truncate ${
              fillPct < 65
                ? 'text-amber-600'
                : meta.autofit && fitScale < 0.999
                  ? 'text-blue-700'
                  : fillPct > 103
                    ? 'text-amber-700'
                    : 'text-emerald-700'
            }`}
          >
            {meta.autofit && fitScale < 0.999
              ? `1 页 A4 · 已缩至 ${Math.round(fitScale * 100)}%`
              : pageCount > 1
                ? `约 ${pageCount} 页 A4 · 填充 ${fillPct}%`
                : fillPct < 65
                  ? `1 页 A4 · 填充偏少 ${fillPct}%`
                  : `1 页 A4 · 填充 ${fillPct}%`}
            {` · ${countResumeChars(doc)} 字`}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onAdjustZoom(-0.08)}
            aria-label="缩小预览"
            className="rounded p-1 hover:bg-slate-100 text-slate-600"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            title="重置视图缩放"
            className="min-w-[40px] text-center font-mono text-[11px] tabular-nums text-slate-700 hover:text-slate-950"
          >
            {Math.round(effectiveScale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onAdjustZoom(0.08)}
            aria-label="放大预览"
            className="rounded p-1 hover:bg-slate-100 text-slate-600"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
