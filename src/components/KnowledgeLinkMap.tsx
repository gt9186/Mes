import { useMemo } from 'react';
import type {
  EntityItem,
  EntityRelation,
  KeptFile,
  KnowledgeBrief,
} from '../types/mes';

interface KnowledgeLinkMapProps {
  briefs: KnowledgeBrief[];
  keptFiles: KeptFile[];
  entities: EntityItem[];
  entityRelations: EntityRelation[];
  onSelectEntity: (entityId: string) => void;
  onSelectTopic: (topic: string) => void;
}

interface PositionedNode {
  id: string;
  label: string;
  sublabel: string;
  kind: 'topic' | 'person' | 'corporation';
  x: number;
  y: number;
}

interface Edge {
  from: PositionedNode;
  to: PositionedNode;
  label?: string;
  style: 'relation' | 'topic';
}

function ellipsize(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function KnowledgeLinkMap({
  briefs,
  keptFiles,
  entities,
  entityRelations,
  onSelectEntity,
  onSelectTopic,
}: KnowledgeLinkMapProps) {
  const { topicNodes, entityNodes, edges, svgHeight } = useMemo(() => {
    // Gather unique Topic Hubs
    const topicSet = new Set<string>();
    for (const b of briefs) topicSet.add(b.topicCluster || b.category);
    for (const f of keptFiles) topicSet.add(f.topicCluster || f.category);
    const topics = Array.from(topicSet).slice(0, 10);

    const visibleEntities = entities.slice(0, 14);
    const rowCount = Math.max(topics.length, visibleEntities.length, 3);
    const height = Math.max(360, rowCount * 76 + 60);

    const tNodes: PositionedNode[] = topics.map((topic, idx) => {
      const count =
        briefs.filter((b) => (b.topicCluster || b.category) === topic).length +
        keptFiles.filter((f) => (f.topicCluster || f.category) === topic).length;
      return {
        id: `topic:${topic}`,
        label: topic,
        sublabel: `${count} item${count === 1 ? '' : 's'}`,
        kind: 'topic',
        x: 190,
        y: 56 + idx * 72,
      };
    });

    const eNodes: PositionedNode[] = visibleEntities.map((e, idx) => ({
      id: e.id,
      label: e.name,
      sublabel: e.roleOrSector || (e.kind === 'corporation' ? 'Organization' : 'Person'),
      kind: e.kind,
      x: 660,
      y: 56 + idx * 72,
    }));

    const nodeById = new Map<string, PositionedNode>();
    for (const n of tNodes) nodeById.set(n.id, n);
    for (const n of eNodes) nodeById.set(n.id, n);

    const edgeList: Edge[] = [];
    const seenPairs = new Set<string>();

    // Topic <-> Entity edges from briefs & kept files
    const items = [
      ...briefs.map((b) => ({
        topic: b.topicCluster || b.category,
        text: `${b.title} ${b.summary}`.toLowerCase(),
        linked: b.linkedEntityIds || [],
      })),
      ...keptFiles.map((f) => ({
        topic: f.topicCluster || f.category,
        text: `${f.title} ${f.summary} ${f.fileName}`.toLowerCase(),
        linked: f.linkedEntityIds || [],
      })),
    ];

    for (const item of items) {
      const tNode = nodeById.get(`topic:${item.topic}`);
      if (!tNode) continue;

      for (const e of visibleEntities) {
        const isLinked =
          item.linked.includes(e.id) ||
          [e.name, ...(e.aliases || [])].some(
            (n) => n.length >= 3 && item.text.includes(n.toLowerCase())
          );
        if (!isLinked) continue;
        const eNode = nodeById.get(e.id);
        if (!eNode) continue;
        const key = `${tNode.id}|${eNode.id}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        edgeList.push({ from: tNode, to: eNode, style: 'topic' });
      }
    }

    // Entity <-> Entity edges
    for (const rel of entityRelations) {
      const s = nodeById.get(rel.sourceId);
      const t = nodeById.get(rel.targetId);
      if (!s || !t) continue;
      edgeList.push({ from: s, to: t, label: rel.relationLabel, style: 'relation' });
    }

    return {
      topicNodes: tNodes,
      entityNodes: eNodes,
      edges: edgeList,
      svgHeight: height,
    };
  }, [briefs, entities, entityRelations, keptFiles]);

  if (topicNodes.length === 0 && entityNodes.length === 0) {
    return (
      <div className="mes-card rounded-2xl p-10 text-center text-sm text-slate-500">
        Add notes and run <strong>Dream</strong> to build your interactive Knowledge Link Map.
      </div>
    );
  }

  return (
    <div className="mes-card rounded-2xl overflow-hidden">
      <div className="mes-card-header px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Knowledge Link Map
          </h2>
          <p className="text-xs text-slate-500">
            Tap any Topic Hub to filter notes, or any Person/Org to open their full Dossier
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Topic Hub
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Person
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Organization
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto bg-[#f8fafd] p-4">
        <svg
          viewBox={`0 0 1040 ${svgHeight}`}
          className="w-full min-w-[740px] h-auto"
          role="img"
          aria-label="Knowledge Base entity and topic link map"
        >
          {/* Edges */}
          {edges.map((edge, idx) => {
            if (edge.style === 'topic') {
              const x1 = edge.from.x + 145;
              const y1 = edge.from.y;
              const x2 = edge.to.x - 145;
              const y2 = edge.to.y;
              const mx = (x1 + x2) / 2;
              return (
                <path
                  key={`e-${idx}`}
                  d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.75"
                  strokeOpacity="0.6"
                />
              );
            }

            // Curved arc on right side between two entities
            const x = edge.from.x + 145;
            const y1 = edge.from.y;
            const y2 = edge.to.y;
            const cx = x + 68;
            const cy = (y1 + y2) / 2;
            return (
              <g key={`r-${idx}`}>
                <path
                  d={`M ${x} ${y1} Q ${cx} ${cy}, ${x} ${y2}`}
                  fill="none"
                  stroke="#4f46e5"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
                {edge.label && (
                  <text
                    x={cx + 8}
                    y={cy + 4}
                    fontSize="12"
                    fill="#4338ca"
                    fontWeight="600"
                  >
                    {ellipsize(edge.label, 20)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Topic Hub Nodes (Left) */}
          {topicNodes.map((node) => {
            const topicName = node.id.replace(/^topic:/, '');
            return (
              <g
                key={node.id}
                onClick={() => onSelectTopic(topicName)}
                className="cursor-pointer"
              >
                <rect
                  x={node.x - 145}
                  y={node.y - 26}
                  width="290"
                  height="52"
                  rx="12"
                  fill="#ffffff"
                  stroke="#10b981"
                  strokeWidth="1.5"
                />
                <circle cx={node.x - 125} cy={node.y} r="5" fill="#10b981" />
                <text
                  x={node.x - 110}
                  y={node.y - 3}
                  fontSize="13"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  {ellipsize(node.label, 28)}
                </text>
                <text
                  x={node.x - 110}
                  y={node.y + 15}
                  fontSize="12"
                  fill="#64748b"
                >
                  {ellipsize(node.sublabel, 30)}
                </text>
              </g>
            );
          })}

          {/* Entity Nodes (Right) */}
          {entityNodes.map((node) => {
            const stroke = node.kind === 'corporation' ? '#f59e0b' : '#6366f1';
            return (
              <g
                key={node.id}
                onClick={() => onSelectEntity(node.id)}
                className="cursor-pointer"
              >
                <rect
                  x={node.x - 145}
                  y={node.y - 26}
                  width="290"
                  height="52"
                  rx="12"
                  fill="#ffffff"
                  stroke={stroke}
                  strokeWidth="1.5"
                />
                <circle cx={node.x - 125} cy={node.y} r="5" fill={stroke} />
                <text
                  x={node.x - 110}
                  y={node.y - 3}
                  fontSize="13"
                  fontWeight="600"
                  fill="#0f172a"
                >
                  {ellipsize(node.label, 26)}
                </text>
                <text
                  x={node.x - 110}
                  y={node.y + 15}
                  fontSize="12"
                  fill="#64748b"
                >
                  {ellipsize(node.sublabel, 30)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
