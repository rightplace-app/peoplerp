// Icon + color choices for People lists.
//
// IMPORTANT: every key here MUST also exist in the host's
// `apps/rightplace-core/src/pages/projectIconData.ts` ICON_MAP — the host
// sidebar resolves the list's stored icon name against that map. This file is
// the lucide-only subset of it (same keys, same color presets); the
// RightPlace/heroicons/tabler entries are host-only and deliberately omitted.

import type { LucideIcon } from "lucide-react";
import {
  Rocket, Globe, Briefcase, ShoppingCart, FileText, Palette,
  BarChart3, Wrench, Smartphone, Home, Target, Zap,
  Lock, Package, FlaskConical, Gem, Code, Database,
  Cloud, Mail, Users, Heart, Star, Bookmark,
  Camera, Music, Video, Cpu, Terminal, Shield,
  Layers, Layout, Compass, Map, Coffee, Lightbulb, Grip,
  Megaphone, PenTool, Puzzle, Rss, Send, Server,
  Settings, Truck, Wifi, Award, Bell, Building,
  Calendar, Clipboard, Feather, Flag, Gift, Key,
  LifeBuoy, Monitor, Newspaper, Plane, Radio, Scissors,
  Anchor, Apple, Archive, Atom, Bike, Bird, Bone,
  Book, BookOpen, Bot, Box, Brain, Bug, Cake,
  Calculator, Cat, Cherry, CircleDot, Clock, Crown,
  Diamond, Dog, Download, Eye, Fingerprint, Fish,
  Flame, Flower2, Gamepad2, Ghost, Glasses, GraduationCap,
  Hammer, Hash, Headphones, Hexagon, Image, Infinity,
  Leaf, Library, Link, MapPin, MessageCircle, Mic,
  Microscope, Moon, Mountain, Paintbrush, Pencil, Phone,
  Pill, Pin, Pizza, Plug, Printer, QrCode, Rainbow,
  Sailboat, Scale, Search, Ship, Shirt, Skull,
  Snowflake, Sparkles, Sun, Sword, Tag, Telescope,
  Tent, ThumbsUp, Timer, TreePine, Trophy, Umbrella,
  Upload, Utensils, Wallet, Wand2, Watch, Waves,
  Wind, Wine,
} from "lucide-react";

export const LIST_ICON_MAP: Record<string, LucideIcon> = {
  rocket: Rocket, globe: Globe, briefcase: Briefcase, "shopping-cart": ShoppingCart,
  "file-text": FileText, palette: Palette, "bar-chart": BarChart3, wrench: Wrench,
  smartphone: Smartphone, home: Home, target: Target, zap: Zap,
  lock: Lock, package: Package, flask: FlaskConical, gem: Gem,
  code: Code, database: Database, cloud: Cloud, mail: Mail,
  users: Users, heart: Heart, star: Star, bookmark: Bookmark,
  camera: Camera, music: Music, video: Video, cpu: Cpu,
  terminal: Terminal, shield: Shield, layers: Layers, layout: Layout,
  compass: Compass, map: Map, coffee: Coffee, lightbulb: Lightbulb,
  megaphone: Megaphone, "pen-tool": PenTool, puzzle: Puzzle, rss: Rss,
  send: Send, server: Server, settings: Settings, truck: Truck,
  wifi: Wifi, award: Award, bell: Bell, building: Building,
  calendar: Calendar, clipboard: Clipboard, feather: Feather, flag: Flag,
  gift: Gift, key: Key, "life-buoy": LifeBuoy, monitor: Monitor,
  newspaper: Newspaper, plane: Plane, radio: Radio, scissors: Scissors,
  grip: Grip,
  anchor: Anchor, apple: Apple, archive: Archive, atom: Atom,
  bike: Bike, bird: Bird, bone: Bone, book: Book,
  "book-open": BookOpen, bot: Bot, box: Box, brain: Brain,
  bug: Bug, cake: Cake, calculator: Calculator, cat: Cat,
  cherry: Cherry, "circle-dot": CircleDot, clock: Clock, crown: Crown,
  diamond: Diamond, dog: Dog, download: Download, eye: Eye,
  fingerprint: Fingerprint, fish: Fish, flame: Flame, flower: Flower2,
  gamepad: Gamepad2, ghost: Ghost, glasses: Glasses, "graduation-cap": GraduationCap,
  hammer: Hammer, hash: Hash, headphones: Headphones, hexagon: Hexagon,
  image: Image, infinity: Infinity, leaf: Leaf, library: Library,
  link: Link, "map-pin": MapPin, "message-circle": MessageCircle, mic: Mic,
  microscope: Microscope, moon: Moon, mountain: Mountain, paintbrush: Paintbrush,
  pencil: Pencil, phone: Phone, pill: Pill, pin: Pin,
  pizza: Pizza, plug: Plug, printer: Printer, "qr-code": QrCode,
  rainbow: Rainbow, sailboat: Sailboat, scale: Scale, search: Search,
  ship: Ship, shirt: Shirt, skull: Skull, snowflake: Snowflake,
  sparkles: Sparkles, sun: Sun, sword: Sword, tag: Tag,
  telescope: Telescope, tent: Tent, "thumbs-up": ThumbsUp, timer: Timer,
  "tree-pine": TreePine, trophy: Trophy, umbrella: Umbrella, upload: Upload,
  utensils: Utensils, wallet: Wallet, wand: Wand2, watch: Watch,
  waves: Waves, wind: Wind, wine: Wine,
};

export const LIST_ICON_NAMES = Object.keys(LIST_ICON_MAP);

// Identical to the host's projectIconData COLOR_PRESETS.
export const COLOR_PRESETS = [
  // Warm light
  "#fca5a5", "#fdba74", "#fcd34d", "#fde047",
  // Warm vivid
  "#ef4444", "#f97316", "#f59e0b", "#eab308",
  // Green light
  "#bef264", "#86efac", "#6ee7b7", "#5eead4",
  // Green vivid
  "#84cc16", "#22c55e", "#10b981", "#14b8a6",
  // Cool light
  "#67e8f9", "#7dd3fc", "#93c5fd", "#a5b4fc",
  // Cool vivid
  "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1",
  // Purple/Pink light
  "#c4b5fd", "#d8b4fe", "#f0abfc", "#f9a8d4",
  // Purple/Pink vivid
  "#8b5cf6", "#a855f7", "#d946ef", "#ec4899",
  // Rose + Neutrals light
  "#fda4af", "#a8a29e", "#94a3b8", "#cbd5e1",
  // Rose + Neutrals vivid
  "#f43f5e", "#78716c", "#64748b", "#475569",
];
