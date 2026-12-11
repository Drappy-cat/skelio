import React from 'react';
import { StyleSheet, View } from 'react-native';

export type IconName =
  | 'home'
  | 'scan'
  | 'history'
  | 'user'
  | 'users'
  | 'bell'
  | 'chevronRight'
  | 'chevronDown'
  | 'back'
  | 'play'
  | 'stop'
  | 'flame'
  | 'clock'
  | 'target'
  | 'squat'
  | 'pushup'
  | 'situp'
  | 'camera'
  | 'flipCamera'
  | 'settings'
  | 'help'
  | 'logout'
  | 'eye'
  | 'mail'
  | 'lock'
  | 'refresh'
  | 'server'
  | 'check'
  | 'alert'
  | 'trash'
  | 'chart';

interface AppIconProps {
  name: IconName;
  size?: number;
  color?: string;
}

// Primitif segmen garis vektor murni berbasis View (bebas C++ react-native-svg)
const Seg: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  stroke: number;
  scale: number;
}> = ({ x1, y1, x2, y2, color, stroke, scale }) => {
  const sx1 = x1 * scale;
  const sy1 = y1 * scale;
  const sx2 = x2 * scale;
  const sy2 = y2 * scale;
  const dx = sx2 - sx1;
  const dy = sy2 - sy1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return null;
  const rad = Math.atan2(dy, dx);
  const cx = (sx1 + sx2) / 2;
  const cy = (sy1 + sy2) / 2;
  return (
    <View
      style={{
        position: 'absolute',
        left: cx - len / 2,
        top: cy - stroke / 2,
        width: len,
        height: stroke,
        borderRadius: stroke / 2,
        backgroundColor: color,
        transform: [{ rotate: `${rad}rad` }],
      }}
    />
  );
};

const Ring: React.FC<{
  cx: number;
  cy: number;
  r: number;
  color: string;
  stroke: number;
  scale: number;
  fill?: boolean;
}> = ({ cx, cy, r, color, stroke, scale, fill = false }) => {
  const d = r * 2 * scale;
  return (
    <View
      style={{
        position: 'absolute',
        left: cx * scale - d / 2,
        top: cy * scale - d / 2,
        width: d,
        height: d,
        borderRadius: d / 2,
        borderWidth: fill ? 0 : stroke,
        borderColor: color,
        backgroundColor: fill ? color : 'transparent',
      }}
    />
  );
};

const Box: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
  color: string;
  stroke: number;
  scale: number;
  fill?: boolean;
}> = ({ x, y, w, h, rx = 2, color, stroke, scale, fill = false }) => (
  <View
    style={{
      position: 'absolute',
      left: x * scale,
      top: y * scale,
      width: w * scale,
      height: h * scale,
      borderRadius: rx * scale,
      borderWidth: fill ? 0 : stroke,
      borderColor: color,
      backgroundColor: fill ? color : 'transparent',
    }}
  />
);

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 22,
  color = '#15161a',
}) => {
  const s = size / 24;
  const sw = Math.max(1.6, 1.9 * s);
  const p = { color, stroke: sw, scale: s };

  return (
    <View style={[styles.wrap, { width: size, height: size }]} pointerEvents="none">
      {name === 'home' && (
        <>
          <Seg x1={3} y1={11} x2={12} y2={3.5} {...p} />
          <Seg x1={12} y1={3.5} x2={21} y2={11} {...p} />
          <Seg x1={5.5} y1={10} x2={5.5} y2={20} {...p} />
          <Seg x1={18.5} y1={10} x2={18.5} y2={20} {...p} />
          <Seg x1={5.5} y1={20} x2={18.5} y2={20} {...p} />
          <Box x={9.5} y={14} w={5} h={6} rx={1} {...p} />
        </>
      )}

      {name === 'scan' && (
        <>
          <Seg x1={4} y1={8} x2={4} y2={4} {...p} />
          <Seg x1={4} y1={4} x2={8} y2={4} {...p} />
          <Seg x1={16} y1={4} x2={20} y2={4} {...p} />
          <Seg x1={20} y1={4} x2={20} y2={8} {...p} />
          <Seg x1={4} y1={16} x2={4} y2={20} {...p} />
          <Seg x1={4} y1={20} x2={8} y2={20} {...p} />
          <Seg x1={16} y1={20} x2={20} y2={20} {...p} />
          <Seg x1={20} y1={16} x2={20} y2={20} {...p} />
          <Ring cx={12} cy={8.5} r={2.2} {...p} />
          <Seg x1={12} y1={11} x2={12} y2={15.5} {...p} />
          <Seg x1={8.5} y1={13} x2={15.5} y2={13} {...p} />
          <Seg x1={12} y1={15.5} x2={9.5} y2={19} {...p} />
          <Seg x1={12} y1={15.5} x2={14.5} y2={19} {...p} />
        </>
      )}

      {name === 'history' && (
        <>
          <Ring cx={12} cy={12} r={8.5} {...p} />
          <Seg x1={12} y1={7.5} x2={12} y2={12.5} {...p} />
          <Seg x1={12} y1={12.5} x2={15.5} y2={14.5} {...p} />
        </>
      )}

      {name === 'user' && (
        <>
          <Ring cx={12} cy={8} r={3.8} {...p} />
          <Box x={5} y={14.5} w={14} h={6} rx={3} {...p} />
        </>
      )}

      {name === 'users' && (
        <>
          <Ring cx={9.5} cy={8} r={3.2} {...p} />
          <Box x={3.5} y={14} w={12} h={5.5} rx={2.8} {...p} />
          <Ring cx={17} cy={8.5} r={2.4} {...p} />
          <Seg x1={16.5} y1={14} x2={20.5} y2={14} {...p} />
          <Seg x1={20.5} y1={14} x2={20.5} y2={19} {...p} />
        </>
      )}

      {name === 'bell' && (
        <>
          <Box x={6} y={6} w={12} h={10} rx={5} {...p} />
          <Seg x1={4} y1={16.5} x2={20} y2={16.5} {...p} />
          <Seg x1={10} y1={19.5} x2={14} y2={19.5} {...p} />
        </>
      )}

      {name === 'chevronRight' && (
        <>
          <Seg x1={9} y1={6} x2={15} y2={12} {...p} />
          <Seg x1={15} y1={12} x2={9} y2={18} {...p} />
        </>
      )}

      {name === 'chevronDown' && (
        <>
          <Seg x1={6} y1={9} x2={12} y2={15} {...p} />
          <Seg x1={12} y1={15} x2={18} y2={9} {...p} />
        </>
      )}

      {name === 'back' && (
        <>
          <Seg x1={15} y1={6} x2={9} y2={12} {...p} />
          <Seg x1={9} y1={12} x2={15} y2={18} {...p} />
        </>
      )}

      {name === 'play' && (
        <>
          <Seg x1={8} y1={5.5} x2={18} y2={12} {...p} />
          <Seg x1={18} y1={12} x2={8} y2={18.5} {...p} />
          <Seg x1={8} y1={5.5} x2={8} y2={18.5} {...p} />
        </>
      )}

      {name === 'stop' && <Box x={7} y={7} w={10} h={10} rx={2} {...p} fill />}

      {name === 'flame' && (
        <>
          <Seg x1={12} y1={3.5} x2={17.5} y2={11} {...p} />
          <Seg x1={17.5} y1={11} x2={15.5} y2={19.5} {...p} />
          <Seg x1={15.5} y1={19.5} x2={8.5} y2={19.5} {...p} />
          <Seg x1={8.5} y1={19.5} x2={6.5} y2={11.5} {...p} />
          <Seg x1={6.5} y1={11.5} x2={12} y2={3.5} {...p} />
          <Ring cx={12} cy={15} r={2.2} {...p} />
        </>
      )}

      {name === 'clock' && (
        <>
          <Ring cx={12} cy={12} r={8.5} {...p} />
          <Seg x1={12} y1={7} x2={12} y2={12} {...p} />
          <Seg x1={12} y1={12} x2={15} y2={14} {...p} />
        </>
      )}

      {name === 'target' && (
        <>
          <Ring cx={12} cy={12} r={8.5} {...p} />
          <Ring cx={12} cy={12} r={4} {...p} />
          <Ring cx={12} cy={12} r={1.2} {...p} fill />
        </>
      )}

      {name === 'pushup' && (
        <>
          <Ring cx={18.5} cy={8.5} r={2} {...p} />
          <Seg x1={16} y1={10.5} x2={9.5} y2={13.5} {...p} />
          <Seg x1={9.5} y1={13.5} x2={3.5} y2={15.5} {...p} />
          <Seg x1={13.5} y1={11.5} x2={14.5} y2={18} {...p} />
          <Seg x1={3.5} y1={15.5} x2={3.5} y2={18.5} {...p} />
          <Seg x1={2.5} y1={18.5} x2={21} y2={18.5} {...p} />
        </>
      )}

      {name === 'squat' && (
        <>
          <Ring cx={14.5} cy={4.5} r={2} {...p} />
          <Seg x1={13.5} y1={7} x2={10.5} y2={12.5} {...p} />
          <Seg x1={10.5} y1={12.5} x2={15} y2={15} {...p} />
          <Seg x1={15} y1={15} x2={16} y2={20} {...p} />
          <Seg x1={12.5} y1={9} x2={18.5} y2={9.5} {...p} />
          <Seg x1={10.5} y1={12.5} x2={7} y2={19.5} {...p} />
        </>
      )}

      {name === 'situp' && (
        <>
          <Ring cx={8} cy={6.5} r={2} {...p} />
          <Seg x1={9} y1={9} x2={12.5} y2={15.5} {...p} />
          <Seg x1={12.5} y1={15.5} x2={16.5} y2={11.5} {...p} />
          <Seg x1={16.5} y1={11.5} x2={20.5} y2={17.5} {...p} />
          <Seg x1={4} y1={18} x2={21} y2={18} {...p} />
        </>
      )}

      {name === 'camera' && (
        <>
          <Box x={3} y={6.5} w={18} h={13} rx={2.5} {...p} />
          <Seg x1={8.5} y1={6.5} x2={10} y2={4.5} {...p} />
          <Seg x1={10} y1={4.5} x2={14} y2={4.5} {...p} />
          <Seg x1={14} y1={4.5} x2={15.5} y2={6.5} {...p} />
          <Ring cx={12} cy={13} r={3.5} {...p} />
        </>
      )}

      {name === 'flipCamera' && (
        <>
          <Box x={3.5} y={6.5} w={17} h={12.5} rx={2.5} {...p} />
          <Ring cx={12} cy={12.8} r={3} {...p} />
          <Seg x1={9} y1={4} x2={15} y2={4} {...p} />
          <Seg x1={13} y1={2.5} x2={15.2} y2={4} {...p} />
        </>
      )}

      {name === 'settings' && (
        <>
          <Ring cx={12} cy={12} r={3.4} {...p} />
          <Ring cx={12} cy={12} r={8} {...p} />
          <Seg x1={12} y1={2.5} x2={12} y2={5} {...p} />
          <Seg x1={12} y1={19} x2={12} y2={21.5} {...p} />
          <Seg x1={2.5} y1={12} x2={5} y2={12} {...p} />
          <Seg x1={19} y1={12} x2={21.5} y2={12} {...p} />
        </>
      )}

      {name === 'help' && (
        <>
          <Ring cx={12} cy={12} r={8.8} {...p} />
          <Seg x1={9.8} y1={9} x2={12.2} y2={7.5} {...p} />
          <Seg x1={12.2} y1={7.5} x2={14.3} y2={9.2} {...p} />
          <Seg x1={14.3} y1={9.2} x2={12} y2={12.2} {...p} />
          <Seg x1={12} y1={12.2} x2={12} y2={14} {...p} />
          <Ring cx={12} cy={17} r={1} {...p} fill />
        </>
      )}

      {name === 'logout' && (
        <>
          <Seg x1={14} y1={4.5} x2={19.5} y2={4.5} {...p} />
          <Seg x1={19.5} y1={4.5} x2={19.5} y2={19.5} {...p} />
          <Seg x1={14} y1={19.5} x2={19.5} y2={19.5} {...p} />
          <Seg x1={4} y1={12} x2={15} y2={12} {...p} />
          <Seg x1={11} y1={8} x2={15} y2={12} {...p} />
          <Seg x1={11} y1={16} x2={15} y2={12} {...p} />
        </>
      )}

      {name === 'eye' && (
        <>
          <Box x={3} y={8} w={18} h={8} rx={4} {...p} />
          <Ring cx={12} cy={12} r={2.3} {...p} />
        </>
      )}

      {name === 'mail' && (
        <>
          <Box x={3} y={5.5} w={18} h={13} rx={2} {...p} />
          <Seg x1={3.5} y1={6.5} x2={12} y2={12.5} {...p} />
          <Seg x1={12} y1={12.5} x2={20.5} y2={6.5} {...p} />
        </>
      )}

      {name === 'lock' && (
        <>
          <Box x={4.5} y={10.5} w={15} h={10} rx={2} {...p} />
          <Box x={8} y={5} w={8} h={6} rx={4} {...p} />
        </>
      )}

      {name === 'refresh' && (
        <>
          <Ring cx={12} cy={12} r={7.5} {...p} />
          <Seg x1={16} y1={4.5} x2={20} y2={8} {...p} />
          <Seg x1={20} y1={3.8} x2={20} y2={8} {...p} />
        </>
      )}

      {name === 'server' && (
        <>
          <Box x={3.5} y={4.5} w={17} h={6} rx={2} {...p} />
          <Box x={3.5} y={13.5} w={17} h={6} rx={2} {...p} />
          <Ring cx={7.5} cy={7.5} r={1} {...p} fill />
          <Ring cx={7.5} cy={16.5} r={1} {...p} fill />
        </>
      )}

      {name === 'check' && (
        <>
          <Seg x1={5} y1={12.5} x2={10} y2={17.5} {...p} />
          <Seg x1={10} y1={17.5} x2={19.5} y2={7} {...p} />
        </>
      )}

      {name === 'alert' && (
        <>
          <Ring cx={12} cy={12} r={8.8} {...p} />
          <Seg x1={12} y1={7.5} x2={12} y2={13} {...p} />
          <Ring cx={12} cy={16.5} r={1} {...p} fill />
        </>
      )}

      {name === 'trash' && (
        <>
          <Seg x1={4.5} y1={6.5} x2={19.5} y2={6.5} {...p} />
          <Seg x1={9.5} y1={4} x2={14.5} y2={4} {...p} />
          <Box x={6.5} y={6.5} w={11} h={13.5} rx={2} {...p} />
          <Seg x1={10} y1={10} x2={10} y2={16.5} {...p} />
          <Seg x1={14} y1={10} x2={14} y2={16.5} {...p} />
        </>
      )}

      {name === 'chart' && (
        <>
          <Seg x1={4} y1={19.5} x2={20} y2={19.5} {...p} />
          <Box x={5.5} y={12} w={3} h={7.5} rx={1} {...p} fill />
          <Box x={10.5} y={7} w={3} h={12.5} rx={1} {...p} fill />
          <Box x={15.5} y={4.5} w={3} h={15} rx={1} {...p} fill />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
});
