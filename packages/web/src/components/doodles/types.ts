export interface DoodleProps {
  className?: string;
}

export interface IconDoodleProps extends DoodleProps {
  size?: "sm" | "md" | "lg";
  animate?: boolean;
}

export interface CharacterDoodleProps extends DoodleProps {
  animate?: boolean;
}
