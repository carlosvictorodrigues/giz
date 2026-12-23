import React, { useEffect, useRef, useState } from "react";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import water from "./assets/water.glb?url";
import helix from "./assets/helix.glb?url";
import projection from "./assets/Projection.mp4?url";
import odds from "./assets/Odds.mp4?url";

const files = { water, helix },
  movies = { projection, odds };
export function Studio3D({ item, playing }) {
  const ref = useRef(null),
    active = useRef(playing),
    wake = useRef(null),
    [error, setError] = useState(false);
  active.current = playing;
  useEffect(() => {
    if (playing) wake.current?.();
  }, [playing]);
  useEffect(() => {
    let renderer,
      frame,
      closed = false,
      mesh;
    const canvas = ref.current;
    const free = (o) =>
      o.traverse((k) => {
        if (k.geometry) k.geometry.dispose();
        if (k.material) for (const m of [k.material].flat()) m.dispose();
      });
    async function mount() {
      const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(32, 1, 0.1, 80);
      camera.position.set(0, 0.3, 5);
      camera.lookAt(0, 0, 0);
      const key = new T.DirectionalLight(0xffffff, 2.4),
        rim = new T.DirectionalLight(0x76daff, 2.8);
      key.position.set(3, 5, 4);
      rim.position.set(-3, 1, -4);
      scene.add(new T.HemisphereLight(0xffffff, 0x9098e3, 1.75), key, rim);
      const shape = item.text;
      if (files[shape]) {
        mesh = (await new GLTFLoader().loadAsync(files[shape])).scene;
        if (closed) {
          free(mesh);
          return;
        }
      } else {
        const geometry = {
          cube: () => new T.BoxGeometry(2, 2, 2),
          cone: () => new T.ConeGeometry(1, 2, 64),
          pyramid: () => new T.ConeGeometry(1.4, 2, 4),
          sphere: () => new T.SphereGeometry(1, 48, 32),
          cylinder: () => new T.CylinderGeometry(1, 1, 2, 56),
          torus: () => new T.TorusGeometry(1, 0.32, 24, 64),
        }[shape]();
        mesh = new T.Mesh(
          geometry,
          new T.MeshStandardMaterial({ color: 0x2388dd, roughness: 0.32 }),
        );
        mesh.add(
          new T.LineSegments(
            new T.EdgesGeometry(geometry),
            new T.LineBasicMaterial({ color: 0x9ae3ff }),
          ),
        );
        mesh.rotation.x = 0.34;
      }
      const bounds = new T.Box3().setFromObject(mesh, true),
        center = bounds.getCenter(new T.Vector3());
      const pivot = new T.Group();
      pivot.add(mesh);
      mesh.position.sub(center);
      // A box diagonal can be much longer than the object. Use the actual
      // vertex envelope around the pivot for a consistent projected diameter.
      pivot.updateMatrixWorld(true);
      const v = new T.Vector3();
      let radius2 = 0;
      pivot.traverse((node) => {
        const vertices = node.geometry?.attributes?.position;
        if (!vertices) return;
        for (let i = 0; i < vertices.count; i++) {
          v.fromBufferAttribute(vertices, i).applyMatrix4(node.matrixWorld);
          radius2 = Math.max(radius2, v.lengthSq());
        }
      });
      if (!radius2) throw Error("mesh");
      pivot.scale.setScalar(1.36 / Math.sqrt(radius2));
      scene.add(pivot);
      renderer = new T.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(540, 540, false);
      let last = performance.now();
      function animate(now) {
        frame = undefined;
        if (closed || !active.current) return;
        if (active.current && now - last >= 31) {
          pivot.rotation.y += Math.min(now - last, 60) * 0.00093;
          renderer.render(scene, camera);
        }
        if (!active.current || now - last >= 31) last = now;
        frame = requestAnimationFrame(animate);
      }
      renderer.render(scene, camera);
      wake.current = () => {
        if (!closed && frame == null && active.current) {
          last = performance.now();
          frame = requestAnimationFrame(animate);
        }
      };
      wake.current();
    }
    mount().catch((e) => {
      if (!closed) setError(e.message);
    });
    return () => {
      closed = true;
      wake.current = null;
      cancelAnimationFrame(frame);
      if (mesh) free(mesh);
      renderer?.dispose();
      renderer?.forceContextLoss();
    };
  }, [item.text]);
  if (error)
    return (
      <div className="asset-fail" data-error="webgl">
        A visualização 3D falhou.
      </div>
    );
  return (
    <canvas
      ref={ref}
      className="art-object"
      data-asset={item.text}
      aria-label={item.text}
    />
  );
}
export function Clip({ item, playing, settled }) {
  const ref = useRef(null);
  useEffect(() => {
    const video = ref.current;
    let frame;
    const start = () => {
      const target =
        item.stop == null
          ? video.duration
          : item.text === "projection"
            ? 0.7 + item.stop * 0.08
            : (video.duration * item.stop) / 100;
      video.dataset.stop = String(target);
      if (!playing) {
        video.pause();
        if (
          settled &&
          item.stop != null &&
          Math.abs(video.currentTime - target) > 0.026
        )
          video.currentTime = target;
        return;
      }
      if (video.currentTime > target + 0.03) {
        video.currentTime = target;
        video.pause();
        return;
      }
      if (video.currentTime >= target - 0.025) return;
      video.playbackRate = Math.min(
        1.25,
        Math.max(0.93, (target - video.currentTime) / 3),
      );
      const stopAtFrame = () => {
        if (video.currentTime >= target - 0.015 || video.ended) {
          video.pause();
          if (!video.ended && Math.abs(target - video.currentTime) > 0.024)
            video.currentTime = target;
        } else frame = requestAnimationFrame(stopAtFrame);
      };
      video.play().catch(() => {});
      frame = requestAnimationFrame(stopAtFrame);
    };
    if (video.readyState >= 1) start();
    else video.addEventListener("loadedmetadata", start, { once: true });
    return () => {
      video.removeEventListener("loadedmetadata", start);
      cancelAnimationFrame(frame);
      video.pause();
    };
  }, [playing, item.text, item.stop, settled]);
  return (
    <video
      ref={ref}
      className="art-object clip"
      data-asset={item.text}
      src={movies[item.text]}
      muted
      playsInline
      preload="auto"
    />
  );
}
