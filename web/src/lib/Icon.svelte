<script lang="ts">
  const paths = {
    left: 'M2 7h2V5h2V3h2V1h2v5h5v4h-5v5H8v-2H6v-2H4V9H2z',
    right: 'M14 7h-2V5h-2V3H8V1H6v5H1v4h5v5h2v-2h2v-2h2V9h2z',
    up: 'M7 1h2v2h2v2h2v2h2v2h-5v6H6V9H1V7h2V5h2V3h2z',
    plug: 'M4 1h2v4h4V1h2v4h2v3h-1v2h-2v2H9v3H7v-3H5v-2H3V8H2V5h2z',
    rewind: 'M0 7h2V5h2V3h2V1h1v6h2V5h2V3h2V1h2v14h-2v-2h-2v-2H9V9H7v6H6v-2H4v-2H2V9H0z',
    restart: 'M2 2h2v2h1V3h2V2h5v1h2v2h1v7h-2v2H5v-2h7v-2h1V6h-1V5H7v1H6v1h2v2H1V2z',
    pause: 'M3 2h4v12H3zm6 0h4v12H9z',
    play: 'M3 1h2v1h2v2h2v1h2v1h2v1h2v2h-2v1h-2v1H9v1H7v2H5v1H3z',
    next: 'M2 2h2v1h2v2h2v1h2v1h1v2h-1v1H8v1H6v2H4v1H2zm10 0h2v12h-2z',
    prev: 'M14 2h-2v1h-2v2H8v1H6v1H5v2h1v1h2v1h2v2h2v1h2zM2 2h2v12H2z',
    sound: 'M0 6h3V5h2V3h2V2h1v12H7v-1H5v-2H3v-1H0zm10-1h2v6h-2zm2-3h2v2h-2zm2 2h2v8h-2zm-2 8h2v2h-2z',
    mute: 'M0 6h3V5h2V3h2V2h1v12H7v-1H5v-2H3v-1H0zm10-1h2v2h-2zm2 2h2v2h-2zm2 2h2v2h-2zm0-4h2v2h-2zm-4 4h2v2h-2z',
    check: 'M1 8h3v2h2v1h1V9h2V7h2V5h2V3h2v4h-2v2h-2v2H9v2H7v2H5v-2H3v-2H1z',
    help: 'M3 2h2V1h6v1h2v5h-2v2H9v2H6V8h2V6h2V4H6v2H3zm3 11h3v3H6z',
    down: 'M2 5h3v2h2v2h2V7h2V5h3v3h-2v2h-2v2H6v-2H4V8H2z',
    clock:
      'M5 1h6v2H5zM4 4h8v1h2v2h1v5h-2v2h-2v1H5v-1H3v-2H1V7h1V5h2zm1 2v1H4v5h2v1h4v-1h2V7h-1V6zm2 1h2v3h2v1H7z',
    battery: 'M6 0h4v2h3v14H3V2h3zm-1 4v10h6V4zm1 1h4v8H6z',
    expand: 'M1 1h6v2H3v4H1zm8 0h6v6h-2V3H9zM1 9h2v4h4v2H1zm12 0h2v6H9v-2h4z',
    flag: 'M2 1h2v1h5v1h5v8H8v-1H4v5H2z',
    ghost: 'M5 1h6v1h2v2h1v2h1v9h-3v-2h-2v2H6v-2H4v2H1V6h1V4h1V2h2zm0 5v3h2V6zm5 0v3h2V6z',
  };
  let { name, size = 16 }: { name: keyof typeof paths; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 16 16"
  aria-hidden="true"
  fill="currentColor"
  fill-rule="evenodd"
  shape-rendering="crispEdges"
>
  <path d={paths[name]} />
</svg>
