import { expect, test } from "vitest";
import { stripJpegMetadata } from "@/lib/jpeg";

const segment = (marker: number, body: number[]) =>
  [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const jfif = segment(0xe0, ascii("JFIF\0"));
const exif = segment(0xe1, ascii("Exif\0\0GPS 41.9N 12.5E"));
const comment = segment(0xfe, ascii("Rosa's kitchen"));
const table = segment(0xdb, [0, 1, 2, 3]);
const scan = [...segment(0xda, [1, 2, 3]), 9, 8, 0xff, 0x00, 7, 0xff, 0xd9];

test("drops location, comments and other notes, keeping the picture", () => {
  const photo = new Uint8Array([0xff, 0xd8, ...jfif, ...exif, ...comment, ...table, ...scan]);
  expect([...stripJpegMetadata(photo)!]).toEqual([0xff, 0xd8, ...jfif, ...table, ...scan]);
});

test("leaves a JPEG with nothing to remove unchanged", () => {
  const photo = new Uint8Array([0xff, 0xd8, ...jfif, ...table, ...scan]);
  expect([...stripJpegMetadata(photo)!]).toEqual([...photo]);
});

test("refuses anything that isn't a whole JPEG", () => {
  expect(stripJpegMetadata(new Uint8Array(ascii("\x89PNG\r\n")))).toBeNull();
  expect(stripJpegMetadata(new Uint8Array(ascii("<svg onload=alert(1)>")))).toBeNull();
  expect(stripJpegMetadata(new Uint8Array([0xff, 0xd8, ...exif.slice(0, 8)]))).toBeNull(); // cut short
  expect(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0x12, 0x34]))).toBeNull();
  expect(stripJpegMetadata(new Uint8Array([0xff, 0xd8, ...jfif]))).toBeNull(); // no picture
});
