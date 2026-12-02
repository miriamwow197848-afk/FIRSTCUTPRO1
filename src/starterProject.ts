import { MediaItem } from './media';
import {
  Project,
  addTransitionAt,
  allocId,
  appendClip,
  createEmptyProject,
  defaultTitleSpec,
  relayout,
} from './model';

export function createStarterProject(mediaItems: MediaItem[]): Project {
  const project = createEmptyProject('Mi proyecto');
  project.width = 1920;
  project.height = 1080;
  project.fps = 30.0;

  appendClip(project, { type: 'generator', gen: 'Gradient' }, 'Degradado', 6.0, 1.0, 0);
  appendClip(project, { type: 'generator', gen: 'Bars' }, 'Barras de color', 4.0, 1.0, 0);
  appendClip(project, { type: 'generator', gen: 'Countdown' }, 'Cuenta atrás', 5.0, 1.0, 0);
  appendClip(project, { type: 'generator', gen: 'Grid' }, 'Cuadrícula', 4.0, 1.0, 0);

  const first = project.primary[0];
  if (first) {
    const cid = allocId(project);
    project.connected.push({
      id: cid,
      kind: {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-epic',
          presetKind: 'cinematic',
          text: 'FINAL DOG PRO',
          subtitle: 'EDICIÓN NO LINEAL · MOTOR GPU',
          size: 118,
          color: [255, 255, 255],
          accentColor: [224, 185, 115],
          letterSpacing: 12,
          trackingAnim: 14,
          animIn: 'trackingExpand',
          animOut: 'fade',
          animInDur: 0.9,
          animOutDur: 0.65,
        }),
      },
      lane: 1,
      start: 0.6,
      dur: 4.4,
      srcIn: 0,
      anchor: first.id,
      offset: 0.6 - first.start,
      volume: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: false,
      transitionIn: 0,
      name: 'Épico Cinematográfico',
    });
  }

  const third = project.primary[2];
  if (third) {
    const cid = allocId(project);
    project.connected.push({
      id: cid,
      kind: {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'lt-editorial',
          presetKind: 'lowerThird',
          text: 'Final Dog Studio',
          subtitle: 'Editor de vídeo profesional',
          size: 60,
          color: [255, 255, 255],
          accentColor: [61, 139, 240],
          align: 'Left',
          x: 0.07,
          y: 0.8,
          shadow: true,
          bgEnabled: true,
          bgColor: [14, 16, 22],
          bgOpacity: 0.74,
          bgRadius: 8,
          animIn: 'slideRight',
          animOut: 'slideLeft',
          animInDur: 0.55,
          animOutDur: 0.45,
        }),
      },
      lane: 1,
      start: third.start + 0.5,
      dur: 4.0,
      srcIn: 0,
      anchor: third.id,
      offset: 0.5,
      volume: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: false,
      transitionIn: 0,
      name: 'Tercio Editorial',
    });
  }

  addTransitionAt(project, 6.0, 1.0);
  addTransitionAt(project, 10.0, 1.0);

  const tone = mediaItems.find((m) => m.name === 'Tono ambiental');
  if (tone && first) {
    const cid = allocId(project);
    project.connected.push({
      id: cid,
      kind: { type: 'media', mediaId: tone.id },
      lane: -1,
      start: 0,
      dur: 15.0,
      srcIn: 0,
      anchor: first.id,
      offset: 0,
      volume: 0.55,
      fadeIn: 0.4,
      fadeOut: 1.2,
      enabled: true,
      muted: false,
      transitionIn: 0,
      name: 'Tono ambiental',
    });
  }

  relayout(project);
  return project;
}
