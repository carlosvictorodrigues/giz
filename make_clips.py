"""Animações matemáticas originais. Sem dados de usuário, LaTeX ou código do modelo."""
from manim import *
class Odds(Scene):
    def construct(self):
        for k,col in enumerate(["#53DBC7","#72AFFF","#F8C354","#FF8595","#B296FF"]):
            coords=[(i,k) for i in range(k)]+[(k,j) for j in range(k,-1,-1)]
            blocks=VGroup(*[RoundedRectangle(corner_radius=.075,width=1,height=1,color=col,fill_opacity=.68,stroke_width=2).move_to([-4.3+1.12*i,2.24-1.12*j,0]) for i,j in coords])
            self.play(LaggedStart(*[DrawBorderThenFill(b) for b in blocks],lag_ratio=.115),run_time=1.18)
            text=Text(f"+ {2*k+1}   →   {(k+1)**2}",font="Segoe UI",weight=BOLD,font_size=38,color=col).move_to([3.45,2.24-1.12*k,0])
            self.play(Write(text),run_time=.52)
            self.wait(.24)
class Projection(Scene):
    def construct(self):
        a=ValueTracker(0)
        o=LEFT*4
        p=lambda:o+2.3*np.array([np.cos(a.get_value()),np.sin(a.get_value()),0])
        q=lambda:np.array([-1+1.06*a.get_value(),p()[1],0])
        self.play(Create(Circle(radius=2.3,color="#68AFFF").move_to(o)),Create(Line(LEFT*6.6,RIGHT*6.5,stroke_opacity=.45)),run_time=.7)
        self.add(always_redraw(lambda: Line(o,p(),color="#FFD264",stroke_width=5)),
            always_redraw(lambda: DashedLine(p(),q(),color="#FFB170",dash_length=.14,stroke_width=2)),
            TracedPath(q,stroke_color="#44EDC3",stroke_width=6),
            always_redraw(lambda: Dot(p(),color="#FFD264",radius=.12)),
            always_redraw(lambda: Dot(q(),color="#44EDC3",radius=.11)))
        self.play(a.animate.set_value(TAU),rate_func=linear,run_time=8)
        self.wait(.5)
