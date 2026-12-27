import React from 'react';
import { ItemId } from '../game/types';

interface ItemIconProps {
  item: ItemId;
  size?: number;
  className?: string;
}

/**
 * 16x16 crisp-edge pixel-art Pokémon cave mining icons
 * tuned to the warm Stardew Valley Mines palette (muted earthy minerals, #1A120B outlines).
 */
export const ItemIcon: React.FC<ItemIconProps> = ({ item, size = 20, className = '' }) => {
  switch (item) {
    case 'tumblestone':
      // Rustic amber-terracotta Pokémon Tumblestone chunk
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          {/* Outline */}
          <rect x="4" y="2" width="7" height="1" fill="#1A120B" />
          <rect x="3" y="3" width="1" height="2" fill="#1A120B" />
          <rect x="11" y="3" width="2" height="2" fill="#1A120B" />
          <rect x="2" y="5" width="1" height="6" fill="#1A120B" />
          <rect x="13" y="5" width="1" height="6" fill="#1A120B" />
          <rect x="3" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="12" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="4" y="13" width="8" height="1" fill="#1A120B" />
          {/* Stone body */}
          <rect x="4" y="3" width="7" height="2" fill="#C47A3A" />
          <rect x="3" y="5" width="10" height="6" fill="#9E5E2A" />
          <rect x="4" y="11" width="8" height="2" fill="#6B4226" />
          {/* Warm highlight facets */}
          <rect x="5" y="4" width="4" height="2" fill="#E8A838" />
          <rect x="4" y="5" width="3" height="3" fill="#F4C15D" />
          <rect x="5" y="6" width="2" height="1" fill="#F5E6C8" />
          {/* Mineral shadow & fleck */}
          <rect x="9" y="8" width="3" height="3" fill="#5C4A3A" />
          <rect x="10" y="9" width="2" height="2" fill="#3D3228" />
        </svg>
      );

    case 'ironChunk':
      // Weathered ore chunk with metallic iron veins
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          <rect x="5" y="2" width="6" height="1" fill="#1A120B" />
          <rect x="3" y="3" width="2" height="2" fill="#1A120B" />
          <rect x="11" y="3" width="2" height="2" fill="#1A120B" />
          <rect x="2" y="5" width="1" height="6" fill="#1A120B" />
          <rect x="13" y="5" width="1" height="6" fill="#1A120B" />
          <rect x="3" y="11" width="2" height="2" fill="#1A120B" />
          <rect x="11" y="11" width="2" height="2" fill="#1A120B" />
          <rect x="5" y="13" width="6" height="1" fill="#1A120B" />
          {/* Base rock & iron */}
          <rect x="5" y="3" width="6" height="2" fill="#7D7268" />
          <rect x="3" y="5" width="10" height="6" fill="#5C4A3A" />
          <rect x="5" y="11" width="6" height="2" fill="#3D3228" />
          {/* Ore glint */}
          <rect x="4" y="5" width="4" height="3" fill="#9E9286" />
          <rect x="5" y="5" width="2" height="2" fill="#C9BCA8" />
          <rect x="8" y="7" width="4" height="3" fill="#8B7E72" />
          <rect x="9" y="8" width="2" height="1" fill="#F5E6C8" />
          <rect x="5" y="10" width="4" height="2" fill="#2C1E14" />
        </svg>
      );

    case 'shardBiru':
      // Tall diamond cave sapphire shard (muted slate-mineral teal)
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          <rect x="7" y="1" width="2" height="1" fill="#1A120B" />
          <rect x="6" y="2" width="1" height="2" fill="#1A120B" />
          <rect x="9" y="2" width="1" height="2" fill="#1A120B" />
          <rect x="5" y="4" width="1" height="2" fill="#1A120B" />
          <rect x="10" y="4" width="1" height="2" fill="#1A120B" />
          <rect x="4" y="6" width="1" height="4" fill="#1A120B" />
          <rect x="11" y="6" width="1" height="4" fill="#1A120B" />
          <rect x="5" y="10" width="1" height="2" fill="#1A120B" />
          <rect x="10" y="10" width="1" height="2" fill="#1A120B" />
          <rect x="6" y="12" width="1" height="2" fill="#1A120B" />
          <rect x="9" y="12" width="1" height="2" fill="#1A120B" />
          <rect x="7" y="14" width="2" height="1" fill="#1A120B" />
          {/* Crystal body */}
          <rect x="7" y="2" width="2" height="12" fill="#4D7780" />
          <rect x="6" y="4" width="4" height="8" fill="#4D7780" />
          <rect x="5" y="6" width="6" height="4" fill="#4D7780" />
          {/* Left lit facet */}
          <rect x="6" y="4" width="2" height="6" fill="#7DA8B0" />
          <rect x="5" y="6" width="2" height="3" fill="#A6CBD1" />
          <rect x="7" y="3" width="1" height="3" fill="#E6DEC8" />
          {/* Right shadow facet */}
          <rect x="8" y="6" width="3" height="4" fill="#325259" />
          <rect x="8" y="10" width="2" height="2" fill="#253E45" />
        </svg>
      );

    case 'shardKuning':
      // 4-point star amber thunder shard
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          <rect x="7" y="1" width="2" height="1" fill="#1A120B" />
          <rect x="6" y="2" width="1" height="3" fill="#1A120B" />
          <rect x="9" y="2" width="1" height="3" fill="#1A120B" />
          <rect x="5" y="5" width="1" height="1" fill="#1A120B" />
          <rect x="10" y="5" width="1" height="1" fill="#1A120B" />
          <rect x="2" y="6" width="3" height="1" fill="#1A120B" />
          <rect x="11" y="6" width="3" height="1" fill="#1A120B" />
          <rect x="1" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="14" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="2" y="9" width="3" height="1" fill="#1A120B" />
          <rect x="11" y="9" width="3" height="1" fill="#1A120B" />
          <rect x="5" y="10" width="1" height="1" fill="#1A120B" />
          <rect x="10" y="10" width="1" height="1" fill="#1A120B" />
          <rect x="6" y="11" width="1" height="3" fill="#1A120B" />
          <rect x="9" y="11" width="1" height="3" fill="#1A120B" />
          <rect x="7" y="14" width="2" height="1" fill="#1A120B" />
          {/* Star body */}
          <rect x="7" y="2" width="2" height="12" fill="#E8A838" />
          <rect x="6" y="5" width="4" height="6" fill="#E8A838" />
          <rect x="2" y="7" width="12" height="2" fill="#E8A838" />
          {/* Highlight & shadow */}
          <rect x="7" y="3" width="1" height="4" fill="#F4C15D" />
          <rect x="3" y="7" width="4" height="1" fill="#F4C15D" />
          <rect x="7" y="6" width="2" height="2" fill="#F5E6C8" />
          <rect x="8" y="8" width="4" height="1" fill="#B5751C" />
          <rect x="8" y="9" width="2" height="3" fill="#8C5312" />
        </svg>
      );

    case 'shardMerah':
      // Hexagonal fire-terracotta ruby shard
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          <rect x="5" y="2" width="6" height="1" fill="#1A120B" />
          <rect x="4" y="3" width="1" height="2" fill="#1A120B" />
          <rect x="11" y="3" width="1" height="2" fill="#1A120B" />
          <rect x="3" y="5" width="1" height="2" fill="#1A120B" />
          <rect x="12" y="5" width="1" height="2" fill="#1A120B" />
          <rect x="2" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="13" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="3" y="9" width="1" height="2" fill="#1A120B" />
          <rect x="12" y="9" width="1" height="2" fill="#1A120B" />
          <rect x="4" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="11" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="5" y="13" width="6" height="1" fill="#1A120B" />
          {/* Body */}
          <rect x="5" y="3" width="6" height="10" fill="#B54D38" />
          <rect x="4" y="5" width="8" height="6" fill="#B54D38" />
          <rect x="3" y="7" width="10" height="2" fill="#B54D38" />
          {/* Highlight & deep facet */}
          <rect x="5" y="4" width="4" height="3" fill="#D4745A" />
          <rect x="4" y="6" width="3" height="2" fill="#E89D7A" />
          <rect x="6" y="5" width="1" height="1" fill="#F5E6C8" />
          <rect x="7" y="8" width="5" height="3" fill="#7D2F20" />
          <rect x="6" y="11" width="4" height="2" fill="#632318" />
        </svg>
      );

    case 'shardHijau':
      // Triangular earthy moss-emerald shard
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={`pixel-canvas ${className}`}
          aria-hidden="true"
        >
          <rect x="7" y="2" width="2" height="1" fill="#1A120B" />
          <rect x="6" y="3" width="1" height="2" fill="#1A120B" />
          <rect x="9" y="3" width="1" height="2" fill="#1A120B" />
          <rect x="5" y="5" width="1" height="2" fill="#1A120B" />
          <rect x="10" y="5" width="1" height="2" fill="#1A120B" />
          <rect x="4" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="11" y="7" width="1" height="2" fill="#1A120B" />
          <rect x="3" y="9" width="1" height="2" fill="#1A120B" />
          <rect x="12" y="9" width="1" height="2" fill="#1A120B" />
          <rect x="2" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="13" y="11" width="1" height="2" fill="#1A120B" />
          <rect x="3" y="13" width="10" height="1" fill="#1A120B" />
          {/* Body */}
          <rect x="7" y="3" width="2" height="10" fill="#6D8C48" />
          <rect x="6" y="5" width="4" height="8" fill="#6D8C48" />
          <rect x="5" y="7" width="6" height="6" fill="#6D8C48" />
          <rect x="4" y="9" width="8" height="4" fill="#6D8C48" />
          <rect x="3" y="11" width="10" height="2" fill="#6D8C48" />
          {/* Highlight & shadow facets */}
          <rect x="6" y="5" width="2" height="6" fill="#8FB066" />
          <rect x="4" y="9" width="3" height="3" fill="#8FB066" />
          <rect x="7" y="4" width="1" height="2" fill="#DCE4B8" />
          <rect x="8" y="7" width="3" height="5" fill="#4B662F" />
          <rect x="9" y="11" width="3" height="2" fill="#3B5223" />
        </svg>
      );
  }
};
