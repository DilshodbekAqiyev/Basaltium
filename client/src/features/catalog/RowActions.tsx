import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Power, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type MoveProps = {
  name: string;
  canUp: boolean;
  canDown: boolean;
  onMove: (delta: -1 | 1) => void;
};

export function MoveButtons({ name, canUp, canDown, onMove }: MoveProps) {
  return (
    <div className="flex flex-col">
      <Button variant="ghost" size="icon-xs" aria-label={`${name}: yuqoriga`} disabled={!canUp} onClick={() => onMove(-1)}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon-xs" aria-label={`${name}: pastga`} disabled={!canDown} onClick={() => onMove(1)}>
        <ArrowDown />
      </Button>
    </div>
  );
}

type MenuProps = {
  name: string;
  active: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
};

export function RowMenu({ name, active, onEdit, onToggleActive, onDelete }: MenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`${name}: amallar`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> Tahrirlash
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggleActive}>
          <Power /> {active ? 'Nofaol qilish' : 'Faollashtirish'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 /> O'chirish
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
